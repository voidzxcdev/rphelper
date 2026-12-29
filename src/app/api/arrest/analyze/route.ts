import { NextResponse } from "next/server";
import { analyzeArrest } from "@/lib/arrest-analyze";
import { refuseCrossSite } from "@/lib/request-guard";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;

  let body: { transcript?: unknown; allowGpu?: unknown };
  try {
    body = (await request.json()) as { transcript?: unknown; allowGpu?: unknown };
  } catch {
    return NextResponse.json({ error: "Нужен JSON с расшифровкой." }, { status: 400 });
  }

  const transcript = typeof body.transcript === "string" ? body.transcript : "";
  if (transcript.length > 8000) {
    return NextResponse.json({ error: "Расшифровка слишком длинная." }, { status: 400 });
  }

  try {
    const analysis = await analyzeArrest(transcript, body.allowGpu === true);
    return NextResponse.json(analysis);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось разобрать запись.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
