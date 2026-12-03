#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod credentials;
mod host;

use credentials::Saved;
use host::Host;
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::{atomic::Ordering, Arc},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::Mutex;

struct Desktop {
    data: PathBuf,
    child: Mutex<Option<Arc<Host>>>,
    selection: Mutex<()>,
}
impl Desktop {
    async fn host(&self, app: &AppHandle) -> Result<Arc<Host>, String> {
        let mut current = self.child.lock().await;
        if let Some(host) = current.as_ref().filter(|h| h.alive.load(Ordering::Acquire)) {
            return Ok(host.clone());
        }
        let host = Arc::new(Host::launch(app, &self.data)?);
        *current = Some(host.clone());
        Ok(host)
    }
    async fn restore(&self, app: &AppHandle) -> Result<Arc<Host>, String> {
        let host = self.host(app).await?;
        if !host.active.load(Ordering::Acquire) {
            let _guard = self.selection.lock().await;
            if !host.active.load(Ordering::Acquire) {
                let saved = Saved::load(&self.data)?.ok_or("请先连接模型")?;
                host.call("activate_connection", saved.activate_params()?)
                    .await?;
                host.active.store(true, Ordering::Release);
            }
        }
        Ok(host)
    }
}
fn require_setup(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "onboarding" {
        Ok(())
    } else {
        Err("请在模型连接窗口操作".into())
    }
}
fn require_workspace(window: &WebviewWindow) -> Result<(), String> {
    if matches!(window.label(), "pet" | "panel") {
        Ok(())
    } else {
        Err("请先完成模型连接".into())
    }
}
fn show_window(app: &AppHandle, label: &'static str) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(label) {
        win.show().map_err(|e| e.to_string())?;
        if label != "pet" {
            let _ = win.unminimize();
            let _ = win.set_focus();
        }
        return Ok(());
    }
    let path = match label {
        "onboarding" => "onboarding.html",
        "panel" => "index.html?view=panel",
        _ => "index.html?view=pet",
    };
    let dev_origin = app.config().build.dev_url.as_ref().map(url::Url::origin);
    let mut builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App(path.into()))
        .title(if label == "panel" {
            "胖鲸娘 · 工作台"
        } else {
            "胖鲸娘"
        })
        .on_navigation(move |url| {
            matches!(
                (url.scheme(), url.host_str()),
                ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
            ) || (cfg!(debug_assertions) && dev_origin.as_ref() == Some(&url.origin()))
        });
    if label == "pet" {
        builder = builder
            .inner_size(440., 560.)
            .transparent(true)
            .shadow(false)
            .decorations(false)
            .resizable(false)
            .always_on_top(true)
            .visible_on_all_workspaces(true)
            .focused(false)
            .skip_taskbar(true);
        if let Ok(Some(screen)) = app.primary_monitor() {
            let area = screen.work_area();
            let scale = screen.scale_factor();
            builder = builder.position(
                (area.position.x as f64 + area.size.width as f64) / scale - 450.,
                (area.position.y as f64 + area.size.height as f64) / scale - 570.,
            );
        }
    } else {
        builder = builder
            .inner_size(940., 660.)
            .min_inner_size(560., 470.)
            .center();
    }
    let window = builder.build().map_err(|e| e.to_string())?;
    if label != "onboarding" {
        let win = window.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = win.hide();
            }
        });
    }
    Ok(())
}
fn show_workbench(app: &AppHandle) -> Result<(), String> {
    show_window(app, "pet")?;
    show_window(app, "panel")?;
    if let Some(panel) = app.get_webview_window("panel") {
        let _ = panel.emit("focus-input", ());
    }
    if let Some(setup) = app.get_webview_window("onboarding") {
        setup.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}
fn show_settings(app: &AppHandle) -> Result<(), String> {
    let existing = app.get_webview_window("onboarding");
    show_window(app, "onboarding")?;
    if let Some(window) = existing {
        window
            .emit("refresh-onboarding", ())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
fn open_entry(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let desktop = app.state::<Desktop>();
        if matches!(Saved::load(&desktop.data), Ok(Some(_))) && desktop.restore(&app).await.is_ok()
        {
            let _ = show_workbench(&app);
        } else {
            let _ = show_window(&app, "onboarding");
        }
    });
}
#[tauri::command]
async fn get_onboarding(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Desktop>,
) -> Result<Value, String> {
    require_setup(&window)?;
    let mut data = state
        .host(&app)
        .await?
        .call("get_onboarding", json!({}))
        .await?;
    if let Some(saved) = Saved::load(&state.data).unwrap_or(None) {
        data["savedHasKey"] = json!(saved.has_key());
        data["saved"] = saved.config;
    }
    Ok(data)
}
#[tauri::command]
async fn list_models(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Desktop>,
    input: Value,
) -> Result<Value, String> {
    require_setup(&window)?;
    state.host(&app).await?.call("list_models", input).await
}
fn attach_local_key(input: &mut Value, saved: Option<&Saved>) -> Result<(), String> {
    if input["reuseLocalKey"] == true && input["apiKey"].as_str().unwrap_or("").is_empty() {
        let entry = saved
            .filter(|s| s.matches_local_service(input))
            .ok_or("本地服务已变更，请重新填写 API Key")?;
        input["apiKey"] = entry.activate_params()?["apiKey"].clone();
    }
    Ok(())
}
#[tauri::command]
async fn discover_local(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Desktop>,
    mut input: Value,
) -> Result<Value, String> {
    require_setup(&window)?;
    if input["reuseLocalKey"] == true {
        attach_local_key(&mut input, Saved::load(&state.data)?.as_ref())?;
    }
    state.host(&app).await?.call("discover_local", input).await
}
#[tauri::command]
async fn validate_connection(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Desktop>,
    mut input: Value,
) -> Result<(), String> {
    require_setup(&window)?;
    let _guard = state.selection.lock().await;
    let previous = Saved::load(&state.data).unwrap_or(None);
    attach_local_key(&mut input, previous.as_ref())?;
    let reuse = input["source"] == "saved";
    if reuse {
        let saved = previous.as_ref().ok_or("没有已保存的模型连接")?;
        for key in ["provider", "baseUrl", "model"] {
            if input.get(key).is_some() && input[key] != saved.config[key] {
                return Err("模型配置已改变，请重新输入 API Key".into());
            }
        }
        let stored = saved.activate_params()?;
        input = saved.config.clone();
        input["apiKey"] = stored["apiKey"].clone();
    }
    let host = state.host(&app).await?;
    let result = host.call("validate_connection", input.clone()).await?;
    let next = if reuse {
        previous.clone().unwrap()
    } else {
        Saved::stage(result["config"].clone(), input["apiKey"].as_str())?
    };
    let result = match next.activate_params() {
        Ok(params) => host.call("activate_connection", params).await,
        Err(error) => Err(error),
    };
    if let Err(error) = result {
        if !reuse {
            next.forget_key();
        }
        return Err(error);
    }
    if !reuse {
        if let Err(error) = next.persist(&state.data) {
            next.forget_key();
            host.active.store(false, Ordering::Release);
            return Err(error);
        }
        if let Some(old) = previous {
            old.forget_key();
        }
    }
    host.active.store(true, Ordering::Release);
    show_workbench(&app)
}
#[tauri::command]
fn open_provider_page(window: WebviewWindow, provider: String) -> Result<(), String> {
    require_setup(&window)?;
    let url = match provider.as_str() {
        "deepseek" => "https://platform.deepseek.com/api_keys",
        "openai" => "https://platform.openai.com/api-keys",
        "ollama" => "https://ollama.com/download",
        "lmstudio" => "https://lmstudio.ai/download",
        _ => return Err("请选择官方服务商".into()),
    };
    open::that_detached(url).map_err(|_| "无法打开系统浏览器".into())
}
#[tauri::command]
async fn request(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Desktop>,
    method: String,
    params: Value,
) -> Result<Value, String> {
    require_workspace(&window)?;
    match method.as_str() {
        "status" | "chat" | "follow" | "unfollow" | "send" | "create" | "interrupt" | "asr"
        | "speak" | "stop-speech" | "voice" | "prepare_voice" | "speech-enabled" | "approval" => {
            state.restore(&app).await?.call(&method, params).await
        }
        _ => Err("未知操作".into()),
    }
}
#[tauri::command]
async fn open_model_settings(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    require_workspace(&window)?;
    show_settings(&app)
}
#[tauri::command]
async fn open_panel(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    require_workspace(&window)?;
    show_window(&app, "panel")
}
#[tauri::command]
fn pet_interactive(window: WebviewWindow, interactive: bool) -> Result<(), String> {
    if window.label() != "pet" {
        return Err("需要桌面角色窗口".into());
    }
    window
        .set_ignore_cursor_events(!interactive)
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn pet_pointer(window: WebviewWindow) -> Option<(f64, f64)> {
    if window.label() != "pet" || !window.is_visible().ok()? {
        return None;
    }
    let cursor = window.cursor_position().ok()?;
    let origin = window.inner_position().ok()?;
    let size = window.inner_size().ok()?;
    let scale = window.scale_factor().ok()?;
    let x = cursor.x - f64::from(origin.x);
    let y = cursor.y - f64::from(origin.y);
    (x >= 0. && y >= 0. && x < f64::from(size.width) && y < f64::from(size.height))
        .then_some((x / scale, y / scale))
}
#[tauri::command]
fn drag_pet(window: WebviewWindow, dx: f64, dy: f64) -> Result<(), String> {
    if window.label() != "pet" {
        return Err("该窗口不可拖动".into());
    }
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    window
        .set_position(tauri::PhysicalPosition::new(
            pos.x + (dx * scale).round() as i32,
            pos.y + (dy * scale).round() as i32,
        ))
        .map_err(|e| e.to_string())
}
fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            open_entry(app)
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            get_onboarding,
            list_models,
            validate_connection,
            discover_local,
            open_provider_page,
            open_model_settings,
            open_panel,
            request,
            pet_interactive,
            pet_pointer,
            drag_pet
        ])
        .setup(|app| {
            let dir = if let Some(dir) = std::env::var_os("PANGJINGNIANG_DATA_DIR") {
                PathBuf::from(dir)
            } else if cfg!(target_os = "macos") {
                app.path().data_dir()?.join("胖鲸娘")
            } else {
                app.path().app_data_dir()?
            };
            app.manage(Desktop {
                data: dir,
                child: Mutex::new(None),
                selection: Mutex::new(()),
            });
            let open = MenuItem::with_id(app, "open", "打开胖鲸娘", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "model", "模型连接", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &settings, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("胖鲸娘")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "quit" => app.exit(0),
                    "model" => {
                        let app = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = show_settings(&app);
                        });
                    }
                    _ => open_entry(app),
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            let _ = app.global_shortcut().on_shortcut(
                "CommandOrControl+Shift+Space",
                |app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(pet) = app.get_webview_window("pet") {
                            let _ = pet.show();
                            let _ = pet.set_focus();
                            let _ = pet.emit("focus-input", ());
                        } else {
                            open_entry(app);
                        }
                    }
                },
            );
            open_entry(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("桌面应用启动失败");
    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            let state = app.state::<Desktop>();
            if let Ok(child) = state.child.try_lock() {
                if let Some(host) = child.as_ref() {
                    tauri::async_runtime::block_on(host.shutdown());
                }
            };
        }
    });
}
