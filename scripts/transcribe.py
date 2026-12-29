#!/usr/bin/env python3
"""Local speech-to-text for a detention recording. Prints one JSON object."""

from __future__ import annotations

import json
import os
import sys


def main() -> int:
    if len(sys.argv) != 2:
        print(json.dumps({"error": "usage: transcribe.py <wav>"}, ensure_ascii=False))
        return 2

    wav_path = sys.argv[1]
    model_name = os.environ.get("ARREST_WHISPER_MODEL", "small")

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print(
            json.dumps(
                {
                    "error": "Не установлен faster-whisper. Выполните: python3 -m pip install faster-whisper",
                },
                ensure_ascii=False,
            )
        )
        return 3

    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    def run(vad: bool) -> tuple[str, object]:
        segments, info = model.transcribe(
            wav_path,
            language="ru",
            vad_filter=vad,
            beam_size=5,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
        return text, info

    text, info = run(True)
    if not text:
        text, info = run(False)
    print(
        json.dumps(
            {
                "text": text,
                "language": info.language,
                "duration": info.duration,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
