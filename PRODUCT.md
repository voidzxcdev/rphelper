# Product

<!-- impeccable:product-schema 1 -->

## Platform

desktop

## Stack

Rust and GPUI Kit 1.2, chosen because the user asked for a native Rust overlay on GPUI Kit.

## Users

A Rockford GTA 5 RP officer, during a detention, with the game running beside the overlay. Inferred from the conversation: the officer needs charges while the detention is still happening, on a PC with an i7-12, 32 GB RAM, and an RTX 3060 whose VRAM is already used by RAGE Multiplayer.

## Product Purpose

Record the officer's microphone and the game audio, transcribe locally, and show which Rockford articles to charge, including related norms and missed detention steps. Success is a usable charge list after the recording stops, without the officer installing models by hand.

## Positioning

The overlay reads the downloaded Rockford legislation corpus and runs Qwen3.5 4B locally on the CPU while the game is open. A generic law browser or a cloud chat cannot do that detention pass.

## Operating Context

Used during GTA 5 RP on Rockford. The game occupies most of the GPU. The officer speaks, the detainee and game audio play, and the overlay stays compact and above the game. Legislation texts live in `data/legislation.json`.

## Capabilities and Constraints

- Compact overlay only. The user chose this over a separate large window.
- First launch downloads the speech model and Qwen3.5 4B automatically and shows a clear setup.
- While the game is open, inference stays on the CPU.
- The result is a recommendation. The officer decides the charges.
- One act is not charged under two articles.
- Open decision: exact always-on-top behavior depends on the OS window APIs available to GPUI.

## Brand Commitments

Product language is Russian. Server name is Rockford. No separate logo was provided.

## Evidence on Hand

- `data/legislation.json` — Rockford legislation corpus
- `data/handbook.md` — detention memo
- Existing web reader and the previous detention analysis flow

## Product Principles

- The overlay stays small enough to sit over the game.
- Setup happens inside the app, with visible progress.
- Charges come from the Rockford corpus, not from invented articles.
- Motion shows state changes: setup, recording, analysis, and results.
- A missing fact is shown as missing, not filled in.

## Accessibility & Inclusion

Russian interface. Controls need visible focus and readable contrast on a dark overlay.
