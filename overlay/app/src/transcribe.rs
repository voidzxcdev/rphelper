use anyhow::{anyhow, Context, Result};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;

pub fn transcribe(samples: &[f32]) -> Result<String> {
    if samples.len() < 1600 {
        return Err(anyhow!("Запись слишком короткая"));
    }
    let helper = helper_path()?;
    let samples_path = std::env::temp_dir().join("rockford-overlay-samples.f32");
    let mut file = std::fs::File::create(&samples_path)?;
    for sample in samples {
        file.write_all(&sample.to_le_bytes())?;
    }
    drop(file);

    let output = Command::new(&helper)
        .arg(crate::paths::whisper_model_path())
        .arg(&samples_path)
        .output()
        .with_context(|| format!("Не удалось запустить {}", helper.display()))?;
    let _ = std::fs::remove_file(&samples_path);
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow!(err.trim().to_string()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn helper_path() -> Result<PathBuf> {
    let exe = std::env::current_exe()?;
    let dir = exe.parent().unwrap_or(exe.as_path());
    let name = if cfg!(windows) {
        "rockford-transcribe.exe"
    } else {
        "rockford-transcribe"
    };
    let candidate = dir.join(name);
    if candidate.exists() {
        return Ok(candidate);
    }
    Err(anyhow!(
        "Рядом с программой нет rockford-transcribe. Соберите оба файла командой cargo build --workspace."
    ))
}
