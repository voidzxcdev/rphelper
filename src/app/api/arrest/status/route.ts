import { spawn } from "node:child_process";
import path from "node:path";
import { NextResponse } from "next/server";
import { findLocalModel } from "@/lib/local-model";

function whisperReady() {
  return new Promise<boolean>((resolve) => {
    const child = spawn("python3", [path.join(process.cwd(), "scripts", "check_whisper.py")], {
      stdio: "ignore",
    });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

export async function GET() {
  const [endpoint, whisper] = await Promise.all([findLocalModel(), whisperReady()]);
  const detail = endpoint
    ? `${endpoint.backend === "ollama" ? "Ollama" : "Colibri"}: ${endpoint.model}`
    : "Локальная модель не найдена. Запустите Ollama или Colibri с Qwen3.5 4B.";

  return NextResponse.json({
    modelReady: Boolean(endpoint),
    backend: endpoint?.backend ?? null,
    model: endpoint?.model ?? null,
    whisperReady: whisper,
    detail,
  });
}
