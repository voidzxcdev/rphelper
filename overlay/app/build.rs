use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let out = PathBuf::from(env::var("OUT_DIR").unwrap()).join("embedded_transcribe.bin");
    let source = env::var("ROCKFORD_TRANSCRIBE_EXE").ok().map(PathBuf::from);
    println!("cargo:rerun-if-env-changed=ROCKFORD_TRANSCRIBE_EXE");
    match source {
        Some(path) if path.exists() => {
            println!("cargo:rerun-if-changed={}", path.display());
            fs::copy(&path, &out).expect("copy transcription helper");
        }
        _ => {
            fs::write(&out, []).expect("write empty transcription helper");
        }
    }
}
