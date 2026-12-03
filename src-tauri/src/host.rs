use serde_json::{json, Value};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex as SyncMutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, Command},
    sync::{oneshot, Mutex},
};

type Reply = Result<Value, String>;
type Pending = Arc<SyncMutex<HashMap<u64, oneshot::Sender<Reply>>>>;

pub struct Host {
    input: Mutex<ChildStdin>,
    _child: Child,
    pending: Pending,
    sequence: AtomicU64,
    pub alive: Arc<AtomicBool>,
    pub active: AtomicBool,
}

impl Host {
    pub fn launch(app: &AppHandle, data: &Path) -> Result<Self, String> {
        let root = if cfg!(debug_assertions) {
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap()
                .to_owned()
        } else {
            app.path()
                .resource_dir()
                .map_err(|e| e.to_string())?
                .join("host")
        };
        let node = if cfg!(debug_assertions) {
            std::env::var_os("PANGJINGNIANG_NODE")
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    ["/opt/homebrew/bin/node", "/usr/local/bin/node"]
                        .iter()
                        .map(PathBuf::from)
                        .find(|p| p.is_file())
                        .unwrap_or_else(|| PathBuf::from("node"))
                })
        } else {
            root.join("runtime")
                .join(if cfg!(windows) { "node.exe" } else { "node" })
        };
        let mut cmd = Command::new(node);
        cmd.arg(root.join("src/desktop-host.mjs"))
            .current_dir(&root)
            .env("PANGJINGNIANG_DATA_DIR", data)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        let mut child = cmd
            .spawn()
            .map_err(|_| "无法启动内置模型服务，请检查应用安装".to_string())?;
        let input = child.stdin.take().unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let pending: Pending = Default::default();
        let alive = Arc::new(AtomicBool::new(true));
        let (requests, live, app) = (pending.clone(), alive.clone(), app.clone());
        tauri::async_runtime::spawn(async move {
            while let Ok(Some(line)) = lines.next_line().await {
                let Ok(message) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if let Some(id) = message.get("id").and_then(Value::as_u64) {
                    if let Some(sender) = requests.lock().unwrap().remove(&id) {
                        let result = match message.get("error").and_then(Value::as_str) {
                            Some(error) => Err(error.to_owned()),
                            None => Ok(message["result"].clone()),
                        };
                        let _ = sender.send(result);
                    }
                } else if message.get("event").is_some() {
                    for label in ["pet", "panel"] {
                        let _ = app.emit_to(label, "backend-event", &message);
                    }
                }
            }
            live.store(false, Ordering::Release);
            for (_, sender) in requests.lock().unwrap().drain() {
                let _ = sender.send(Err("后台进程已断开，请核对状态后重试".into()));
            }
        });
        Ok(Self {
            input: Mutex::new(input),
            _child: child,
            pending,
            sequence: AtomicU64::new(1),
            alive,
            active: AtomicBool::new(false),
        })
    }

    pub async fn call(&self, method: &str, params: Value) -> Reply {
        if !self.alive.load(Ordering::Acquire) {
            return Err("后台服务已断开".into());
        }
        let id = self.sequence.fetch_add(1, Ordering::Relaxed);
        let mut frame = serde_json::to_vec(&json!({"id":id,"method":method,"params":params}))
            .map_err(|e| e.to_string())?;
        frame.push(b'\n');
        let (sender, receiver) = oneshot::channel();
        self.pending.lock().unwrap().insert(id, sender);
        if self.input.lock().await.write_all(&frame).await.is_err() {
            self.pending.lock().unwrap().remove(&id);
            self.alive.store(false, Ordering::Release);
            return Err("后台服务已断开".into());
        }
        let timeout = match method {
            "prepare_voice" | "speech-enabled" | "speak" => Duration::from_secs(60 * 60 * 6),
            "chat" => Duration::from_secs(60 * 30),
            "shutdown" => Duration::from_secs(4),
            _ => Duration::from_secs(240),
        };
        match tokio::time::timeout(timeout, receiver).await {
            Ok(Ok(result)) => result,
            _ => {
                self.pending.lock().unwrap().remove(&id);
                Err("操作等待超时，请查看当前状态".into())
            }
        }
    }
    pub async fn shutdown(&self) {
        let _ = self.call("shutdown", Value::Null).await;
    }
}
