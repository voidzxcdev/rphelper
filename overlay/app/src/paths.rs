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

pub fn existing_qwen_gguf() -> Option<PathBuf> {
    let mut candidates = vec![
        PathBuf::from("Qwen3.5-4B-Q4_K_M.gguf"),
        models_dir().join("Qwen3.5-4B-Q4_K_M.gguf"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("Qwen3.5-4B-Q4_K_M.gguf"));
            candidates.push(dir.join("models/Qwen3.5-4B-Q4_K_M.gguf"));
        }
    }
    if let Some(blob) = ollama_qwen_blob() {
        candidates.push(blob);
    }
    candidates.into_iter().find(|path| is_gguf(path))
}

fn ollama_models_dir() -> Option<PathBuf> {
    if let Ok(custom) = std::env::var("OLLAMA_MODELS") {
        return Some(PathBuf::from(custom));
    }
    if cfg!(windows) {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            return Some(PathBuf::from(profile).join(".ollama/models"));
        }
    }
    std::env::var("HOME")
        .ok()
        .map(|home| PathBuf::from(home).join(".ollama/models"))
}

fn ollama_qwen_blob() -> Option<PathBuf> {
    let root = ollama_models_dir()?;
    let manifests = [
        root.join("manifests/registry.ollama.ai/library/qwen3.5/4b"),
        root.join("manifests/registry.ollama.ai/library/qwen3.5/4b-q4_K_M"),
    ];
    for manifest in manifests {
        let Ok(raw) = std::fs::read_to_string(&manifest) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let Some(layers) = value.get("layers").and_then(|layers| layers.as_array()) else {
            continue;
        };
        for layer in layers {
            let media = layer.get("mediaType").and_then(|item| item.as_str()).unwrap_or("");
            if !media.contains("image.model") {
                continue;
            }
            let Some(digest) = layer.get("digest").and_then(|item| item.as_str()) else {
                continue;
            };
            let blob = root.join("blobs").join(digest.replace(':', "-"));
            if is_gguf(&blob) {
                return Some(blob);
            }
        }
    }
    None
}

fn is_gguf(path: &Path) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut magic = [0u8; 4];
    std::io::Read::read_exact(&mut file, &mut magic).is_ok() && &magic == b"GGUF"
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
