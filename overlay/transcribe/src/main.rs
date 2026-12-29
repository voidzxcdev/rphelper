#![cfg_attr(windows, windows_subsystem = "windows")]

use anyhow::{anyhow, Context, Result};
use std::env;
use std::fs;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

fn main() {
    if let Err(err) = run() {
        eprintln!("{err}");
        std::process::exit(1);
    }
}

fn run() -> Result<()> {
    let mut args = env::args().skip(1);
    let model = args.next().ok_or_else(|| anyhow!("нужен путь к модели"))?;
    let samples_path = args.next().ok_or_else(|| anyhow!("нужен файл записи"))?;
    let bytes = fs::read(&samples_path).with_context(|| samples_path.clone())?;
    if bytes.len() % 4 != 0 {
        return Err(anyhow!("файл записи повреждён"));
    }
    let samples: Vec<f32> = bytes
        .chunks_exact(4)
        .map(|chunk| f32::from_le_bytes(chunk.try_into().unwrap()))
        .collect();
    if samples.len() < 1600 {
        return Err(anyhow!("Запись слишком короткая"));
    }

    let ctx = WhisperContext::new_with_params(&model, WhisperContextParameters::default())
        .map_err(|err| anyhow!("Whisper: {err}"))?;
    let mut state = ctx.create_state().map_err(|err| anyhow!("Whisper state: {err}"))?;
    let mut params = FullParams::new(SamplingStrategy::BeamSearch {
        beam_size: 5,
        patience: -1.0,
    });
    params.set_language(Some("ru"));
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    state
        .full(params, &samples)
        .map_err(|err| anyhow!("Расшифровка не удалась: {err}"))?;

    let mut text = String::new();
    for segment in state.as_iter() {
        text.push_str(&segment.to_string());
        text.push(' ');
    }
    println!("{}", text.trim());
    Ok(())
}
