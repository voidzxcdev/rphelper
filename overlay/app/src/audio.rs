use anyhow::{anyhow, Result};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{SampleFormat, Stream, StreamConfig};
use std::sync::{Arc, Mutex};

pub struct Recorder {
    samples: Arc<Mutex<Vec<f32>>>,
    _streams: Vec<Stream>,
    pub game_captured: bool,
}

impl Recorder {
    pub fn start(capture_game: bool) -> Result<Self> {
        let host = cpal::default_host();
        let samples = Arc::new(Mutex::new(Vec::new()));
        let mut streams = Vec::new();

        let mic = host
            .default_input_device()
            .ok_or_else(|| anyhow!("Микрофон не найден"))?;
        let mic_config = mic.default_input_config()?;
        streams.push(open_input(&mic, mic_config.sample_format(), mic_config.into(), samples.clone())?);

        let mut game_captured = false;
        if capture_game {
            if let Some(output) = host.default_output_device() {
                if let Ok(config) = output.default_output_config() {
                    if let Ok(stream) = open_input(
                        &output,
                        config.sample_format(),
                        config.into(),
                        samples.clone(),
                    ) {
                        streams.push(stream);
                        game_captured = true;
                    }
                }
            }
        }

        Ok(Self {
            samples,
            _streams: streams,
            game_captured,
        })
    }

    pub fn level(&self) -> f32 {
        let samples = self.samples.lock().unwrap();
        let tail = samples.iter().rev().take(800);
        let mut sum = 0.0;
        let mut count = 0.0;
        for sample in tail {
            sum += sample.abs();
            count += 1.0;
        }
        if count == 0.0 {
            0.0
        } else {
            (sum / count * 4.0).min(1.0)
        }
    }

    pub fn finish(self) -> Vec<f32> {
        self.samples.lock().unwrap().clone()
    }
}

fn open_input(
    device: &cpal::Device,
    format: SampleFormat,
    config: StreamConfig,
    samples: Arc<Mutex<Vec<f32>>>,
) -> Result<Stream> {
    let channels = config.channels as usize;
    let source_rate = config.sample_rate;
    let err = |err| eprintln!("audio: {err}");
    let stream = match format {
        SampleFormat::F32 => device.build_input_stream(
            config,
            move |data: &[f32], _| push_resampled(data, channels, source_rate, &samples),
            err,
            None,
        )?,
        SampleFormat::I16 => device.build_input_stream(
            config,
            move |data: &[i16], _| {
                let converted: Vec<f32> = data.iter().map(|sample| *sample as f32 / 32768.0).collect();
                push_resampled(&converted, channels, source_rate, &samples);
            },
            err,
            None,
        )?,
        SampleFormat::U16 => device.build_input_stream(
            config,
            move |data: &[u16], _| {
                let converted: Vec<f32> = data
                    .iter()
                    .map(|sample| (*sample as f32 / 32768.0) - 1.0)
                    .collect();
                push_resampled(&converted, channels, source_rate, &samples);
            },
            err,
            None,
        )?,
        other => return Err(anyhow!("Формат звука не поддержан: {other:?}")),
    };
    stream.play()?;
    Ok(stream)
}

fn push_resampled(data: &[f32], channels: usize, source_rate: u32, samples: &Arc<Mutex<Vec<f32>>>) {
    if channels == 0 || source_rate == 0 {
        return;
    }
    let mut mono = Vec::with_capacity(data.len() / channels);
    for frame in data.chunks(channels) {
        let sum: f32 = frame.iter().sum();
        mono.push(sum / channels as f32);
    }
    let ratio = source_rate as f32 / 16_000.0;
    let mut out = samples.lock().unwrap();
    let mut cursor = 0.0;
    while (cursor as usize) < mono.len() {
        out.push(mono[cursor as usize]);
        cursor += ratio;
    }
}
