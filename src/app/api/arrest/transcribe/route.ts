import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/request-guard";

const MAX_BYTES = 20 * 1024 * 1024;

function run(command: string, args: string[], timeoutMs: number) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Превышено время ожидания."));
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;

  const form = await request.formData();
  const file = form.get("audio");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Нужен файл записи." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Запись пустая или больше 20 МБ." }, { status: 400 });
  }

  const dir = await mkdtemp(path.join(tmpdir(), "rockford-arrest-"));
  const inputPath = path.join(dir, "input.webm");
  const wavPath = path.join(dir, "audio.wav");

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    await writeFile(inputPath, bytes);

    const converted = await run(
      "ffmpeg",
      ["-y", "-i", inputPath, "-ac", "1", "-ar", "16000", wavPath],
      60_000,
    );
    if (converted.code !== 0) {
      return NextResponse.json({ error: "Не удалось прочитать аудиозапись." }, { status: 400 });
    }

    const transcribed = await run(
      "python3",
      [path.join(process.cwd(), "scripts", "transcribe.py"), wavPath],
      180_000,
    );
    const line = transcribed.stdout.trim().split("\n").at(-1) ?? "";
    let payload: { text?: string; error?: string } = {};
    try {
      payload = JSON.parse(line) as { text?: string; error?: string };
    } catch {
      payload = { error: "Расшифровка не вернула текст." };
    }
    if (transcribed.code !== 0 || payload.error) {
      return NextResponse.json(
        { error: payload.error ?? "Локальная расшифровка не запустилась." },
        { status: 503 },
      );
    }
    return NextResponse.json({ text: payload.text ?? "" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Расшифровка не удалась.";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
