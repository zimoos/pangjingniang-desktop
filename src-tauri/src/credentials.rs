use keyring::Entry;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, io::Write, path::Path};

const SERVICE: &str = "com.zimoos.pangjingniang.model";
const FILE: &str = "model-connection.json";

#[derive(Clone, Serialize, Deserialize)]
pub struct Saved {
    pub config: Value,
    credential: Option<String>,
}

impl Saved {
    pub fn load(dir: &Path) -> Result<Option<Self>, String> {
        match fs::read(dir.join(FILE)) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map(Some)
                .map_err(|_| "已保存的模型配置无法读取，请重新连接".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(_) => Err("无法读取模型配置".into()),
        }
    }
    pub fn stage(config: Value, key: Option<&str>) -> Result<Self, String> {
        let mut saved = Saved {
            config,
            credential: None,
        };
        if let Some(secret) = key.filter(|k| {
            !k.is_empty()
                && (matches!(saved.config["source"].as_str(), Some("preset" | "custom"))
                    || (saved.config["source"] == "local"
                        && matches!(
                            saved.config["provider"].as_str(),
                            Some("ollama" | "lmstudio")
                        )))
        }) {
            let name = uuid::Uuid::new_v4().to_string();
            Entry::new(SERVICE, &name)
                .and_then(|entry| entry.set_password(secret))
                .map_err(|_| "系统凭据库无法保存 API Key，请解锁后重试".to_string())?;
            saved.credential = Some(name);
        }
        Ok(saved)
    }
    pub fn activate_params(&self) -> Result<Value, String> {
        let key = match &self.credential {
            Some(name) => Entry::new(SERVICE, name)
                .and_then(|entry| entry.get_password())
                .map_err(|_| "系统凭据库未能读取 API Key，请解锁或重新填写".to_string())?,
            None => String::new(),
        };
        Ok(json!({"config":self.config,"apiKey":key}))
    }
    pub fn has_key(&self) -> bool {
        self.credential.is_some()
    }
    pub fn matches_local_service(&self, input: &Value) -> bool {
        if self.config["source"] != "local"
            || input["source"] != "local"
            || !matches!(input["provider"].as_str(), Some("ollama" | "lmstudio"))
            || self.config["provider"] != input["provider"]
        {
            return false;
        }
        let origin = |value: &Value| {
            url::Url::parse(value.as_str()?)
                .ok()
                .map(|url| url.origin())
        };
        let saved = origin(&self.config["baseUrl"]);
        saved.is_some() && saved == origin(&input["baseUrl"])
    }
    pub fn persist(&self, dir: &Path) -> Result<(), String> {
        fs::create_dir_all(dir).map_err(|_| "无法创建模型配置目录")?;
        let mut temp = tempfile::NamedTempFile::new_in(dir).map_err(|_| "无法创建模型配置")?;
        serde_json::to_writer(temp.as_file_mut(), self).map_err(|_| "无法写入模型配置")?;
        temp.flush().map_err(|_| "无法保存模型配置")?;
        temp.as_file().sync_all().map_err(|_| "无法保存模型配置")?;
        temp.persist(dir.join(FILE))
            .map_err(|_| "无法保存模型配置")?;
        Ok(())
    }
    pub fn forget_key(&self) {
        if let Some(name) = &self.credential {
            if let Ok(entry) = Entry::new(SERVICE, name) {
                let _ = entry.delete_credential();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_credentials_are_scoped_to_the_saved_service_and_origin() {
        let config = json!({"source":"local","provider":"lmstudio","model":"my-model","baseUrl":"http://127.0.0.1:1234/v1"});
        let saved = Saved::stage(config.clone(), None).unwrap();
        let mut input = config.clone();
        input["model"] = json!("another-model");
        input["baseUrl"] = json!("http://127.0.0.1:1234");
        assert!(saved.matches_local_service(&input));
        input["baseUrl"] = json!("http://127.0.0.1:4321/v1");
        assert!(!saved.matches_local_service(&input));
        input = config;
        input["provider"] = json!("ollama");
        assert!(!saved.matches_local_service(&input));
    }

    #[test]
    fn local_settings_round_trip_without_a_secret() {
        let directory = tempfile::tempdir().unwrap();
        let config = json!({"source":"local","provider":"local","model":"tiny","baseUrl":""});
        let saved = Saved::stage(config.clone(), Some("transient-process-key")).unwrap();
        assert!(saved.credential.is_none());
        saved.persist(directory.path()).unwrap();
        let bytes = fs::read_to_string(directory.path().join(FILE)).unwrap();
        assert!(!bytes.contains("transient-process-key"));
        let read_back = Saved::load(directory.path()).unwrap().unwrap();
        assert_eq!(
            read_back.activate_params().unwrap(),
            json!({"config":config,"apiKey":""})
        );
        Saved::stage(json!({"source":"existing"}), None)
            .unwrap()
            .persist(directory.path())
            .unwrap();
        assert_eq!(
            Saved::load(directory.path()).unwrap().unwrap().config["source"],
            "existing"
        );
    }
}
