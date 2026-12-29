use anyhow::{anyhow, Context, Result};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;

const EMBEDDED_HELPER: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/embedded_transcribe.bin"));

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

    let mut command = Command::new(&helper);
    command
        .arg(crate::paths::whisper_model_path())
        .arg(&samples_path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let output = command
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
    if !EMBEDDED_HELPER.is_empty() {
        std::fs::write(&candidate, EMBEDDED_HELPER)
            .with_context(|| format!("Не удалось подготовить {}", candidate.display()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut permissions = std::fs::metadata(&candidate)?.permissions();
            permissions.set_mode(0o755);
            std::fs::set_permissions(&candidate, permissions)?;
        }
        return Ok(candidate);
    }
    Err(anyhow!(
        "Рядом с программой нет модуля расшифровки. Скачайте готовый RPHelper.exe или соберите overlay."
    ))
}
