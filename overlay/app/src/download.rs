use anyhow::{anyhow, Context, Result};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::mpsc::Sender;

#[derive(Clone, Debug)]
pub struct SetupProgress {
    pub label: String,
    pub detail: String,
    pub fraction: f32,
    pub done: bool,
    pub error: Option<String>,
}

pub fn ensure_models(tx: Sender<SetupProgress>) -> Result<()> {
    fs::create_dir_all(crate::paths::models_dir())?;
    let _ = tx.send(SetupProgress {
        label: "Готовлю модели".into(),
        detail: "Ollama не нужен. Скачиваются только файлы модели.".into(),
        fraction: 0.02,
        done: false,
        error: None,
    });
    download_if_needed(
        "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
        &crate::paths::whisper_model_path(),
        "Скачиваю модель распознавания речи",
        &tx,
    )?;
    if !model_ready(&crate::paths::qwen_model_path()) {
        if let Some(existing) = crate::paths::existing_qwen_gguf() {
            let _ = tx.send(SetupProgress {
                label: "Беру уже скачанный файл Qwen3.5 4B".into(),
                detail: existing.display().to_string(),
                fraction: 0.4,
                done: false,
                error: None,
            });
            fs::copy(&existing, crate::paths::qwen_model_path())?;
        }
    }
    download_if_needed(
        "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf",
        &crate::paths::qwen_model_path(),
        "Скачиваю файл модели Qwen3.5 4B",
        &tx,
    )?;
    let _ = tx.send(SetupProgress {
        label: "Модели готовы".into(),
        detail: "Можно начинать запись".into(),
        fraction: 1.0,
        done: true,
        error: None,
    });
    Ok(())
}

fn model_ready(dest: &Path) -> bool {
    dest.exists() && dest.metadata().map(|meta| meta.len() > 1_000_000).unwrap_or(false)
}

fn download_if_needed(url: &str, dest: &Path, label: &str, tx: &Sender<SetupProgress>) -> Result<()> {
    if model_ready(dest) {
        let _ = tx.send(SetupProgress {
            label: label.into(),
            detail: "Уже скачано".into(),
            fraction: 1.0,
            done: false,
            error: None,
        });
        return Ok(());
    }

    let partial = dest.with_extension("part");
    let mut response = ureq::get(url)
        .call()
        .with_context(|| format!("Не удалось начать загрузку {url}"))?;
    let total = response
        .headers()
        .get("content-length")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(0);
    let mut reader = response.body_mut().as_reader();
    let mut file = File::create(&partial)?;
    let mut buf = [0u8; 64 * 1024];
    let mut downloaded = 0u64;

    loop {
        let read = reader.read(&mut buf)?;
        if read == 0 {
            break;
        }
        file.write_all(&buf[..read])?;
        downloaded += read as u64;
        let fraction = if total > 0 {
            downloaded as f32 / total as f32
        } else {
            0.0
        };
        let _ = tx.send(SetupProgress {
            label: label.into(),
            detail: format_bytes(downloaded, total),
            fraction,
            done: false,
            error: None,
        });
    }
    file.flush()?;
    if downloaded < 1_000_000 {
        let _ = fs::remove_file(&partial);
        return Err(anyhow!("Загрузка оборвалась: {label}"));
    }
    fs::rename(&partial, dest)?;
    Ok(())
}

fn format_bytes(done: u64, total: u64) -> String {
    let done_mb = done as f32 / 1_048_576.0;
    if total > 0 {
        format!("{done_mb:.0} из {:.0} МБ", total as f32 / 1_048_576.0)
    } else {
        format!("{done_mb:.0} МБ")
    }
}
