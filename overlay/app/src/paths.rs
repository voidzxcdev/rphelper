use std::path::{Path, PathBuf};

pub fn app_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("ROCKFORD_OVERLAY_HOME") {
        return PathBuf::from(custom);
    }
    if cfg!(windows) {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join("RockfordOverlay");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".local/share/rockford-overlay");
    }
    PathBuf::from("rockford-overlay-data")
}

pub fn models_dir() -> PathBuf {
    app_dir().join("models")
}

pub fn whisper_model_path() -> PathBuf {
    models_dir().join("ggml-small.bin")
}

pub fn qwen_model_path() -> PathBuf {
    models_dir().join("Qwen3.5-4B-Q4_K_M.gguf")
}

pub fn legislation_path() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(custom) = std::env::var("ROCKFORD_LAWS") {
        candidates.push(PathBuf::from(custom));
    }
    candidates.push(PathBuf::from("data/legislation.json"));
    candidates.push(PathBuf::from("../data/legislation.json"));
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("data/legislation.json"));
            candidates.push(dir.join("../data/legislation.json"));
        }
    }
    candidates.into_iter().find(|path| Path::new(path).exists())
}

pub fn legislation_json() -> anyhow::Result<String> {
    if let Some(path) = legislation_path() {
        return Ok(std::fs::read_to_string(path)?);
    }
    Ok(include_str!("../../../data/legislation.json").to_string())
}
