"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { articleAnchor } from "@/lib/legislation-meta";
import type { ArrestAnalysis, ArrestStatus } from "@/lib/arrest-types";

const DEMO_TRANSCRIPT =
  "Сотрудник: Стоять, полиция. Вы задержаны. Гражданин достал пистолет без лицензии и ударил напарника. На требование бросить оружие не отреагировал и попытался убежать. При первичном обыске нашли косяк. Лицо было в маске. Наручники надели, права не зачитывали.";

function formatTime(total: number) {
  const minutes = Math.floor(total / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (total % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function articleHref(slug: string, number: string) {
  return `/docs/${slug}#${articleAnchor(number, 0)}`;
}

export function ArrestConsole({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<ArrestStatus | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [captureGame, setCaptureGame] = useState(true);
  const [allowGpu, setAllowGpu] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ArrestAnalysis | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    fetch("/api/arrest/status")
      .then((response) => response.json())
      .then((data: ArrestStatus) => setStatus(data))
      .catch(() =>
        setStatus({
          modelReady: false,
          backend: null,
          model: null,
          whisperReady: false,
          detail: "Не удалось проверить локальные службы.",
        }),
      );
  }, []);

  useEffect(() => {
    return () => stopTracks();
  }, []);

  function stopTracks() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearInterval(timerRef.current);
    for (const stream of streamsRef.current) {
      for (const track of stream.getTracks()) track.stop();
    }
    streamsRef.current = [];
    void audioRef.current?.close();
    audioRef.current = null;
  }

  async function startRecording() {
    setError(null);
    setNotice(null);
    setAnalysis(null);
    chunksRef.current = [];

    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamsRef.current.push(mic);

      let game: MediaStream | null = null;
      if (captureGame) {
        try {
          game = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
          });
          streamsRef.current.push(game);
          if (game.getAudioTracks().length === 0) {
            setNotice(
              "Звук игры не захвачен. В окне выбора включите передачу звука системы или вкладки. Микрофон пишется.",
            );
          }
        } catch {
          setNotice("Запись звука игры отменена. Пишется только микрофон.");
        }
      }

      const context = new AudioContext();
      audioRef.current = context;
      const destination = context.createMediaStreamDestination();
      context.createMediaStreamSource(mic).connect(destination);
      if (game && game.getAudioTracks().length > 0) {
        context
          .createMediaStreamSource(new MediaStream(game.getAudioTracks()))
          .connect(destination);
      }

      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(destination.stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((sum, value) => sum + value, 0) / data.length;
        setLevel(Math.min(100, Math.round(avg)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      const mime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : undefined;
      const recorder = new MediaRecorder(destination.stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start(1000);
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((value) => value + 1);
      }, 1000);
    } catch {
      stopTracks();
      setError("Нет доступа к микрофону. Разрешите запись в браузере.");
    }
  }

  async function stopAndAnalyze() {
    const recorder = recorderRef.current;
    if (!recorder) return;

    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" }));
      };
      recorder.stop();
    });
    setRecording(false);
    stopTracks();
    setLevel(0);

    if (blob.size < 1000) {
      setError("Запись слишком короткая.");
      return;
    }

    setBusy("Расшифровываю запись локально…");
    try {
      const form = new FormData();
      form.set("audio", blob, "detention.webm");
      const response = await fetch("/api/arrest/transcribe", { method: "POST", body: form });
      const data = (await response.json()) as { text?: string; error?: string };
      if (!response.ok) {
        setError(data.error ?? "Не удалось расшифровать запись.");
        setBusy(null);
        return;
      }
      const text = data.text?.trim() ?? "";
      setTranscript(text);
      if (!text) {
        setError("В записи не разобрана речь. Можно вписать текст вручную и разобрать снова.");
        setBusy(null);
        return;
      }
      await analyze(text);
    } catch {
      setError("Расшифровка не удалась.");
      setBusy(null);
    }
  }

  async function analyze(text = transcript) {
    setError(null);
    setBusy("Сверяю запись с законами Rockford. На процессоре это может занять около минуты…");
    try {
      const response = await fetch("/api/arrest/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text, allowGpu }),
      });
      const data = (await response.json()) as ArrestAnalysis & { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Разбор не удался.");
        setAnalysis(null);
        return;
      }
      setAnalysis(data);
    } catch {
      setError("Разбор не удался.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-5"}>
      <section className="rounded-2xl border border-white/10 bg-[#1a1712] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-[0.16em] text-amber-200/80 uppercase">
              Задержание · Rockford
            </p>
            <h2 className={`font-heading text-stone-50 ${compact ? "text-xl" : "text-3xl"}`}>
              Статьи по записи
            </h2>
          </div>
          <div className="text-right text-xs text-stone-400">
            <p>{status?.detail ?? "Проверяю модель…"}</p>
            <p>{status?.whisperReady ? "Расшифровка локальная" : "Расшифровка не установлена"}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!recording ? (
            <Button onClick={() => void startRecording()} disabled={Boolean(busy)}>
              Начать запись
            </Button>
          ) : (
            <Button variant="destructive" onClick={() => void stopAndAnalyze()}>
              Стоп и разобрать
            </Button>
          )}
          <span className="font-mono text-sm text-amber-100">
            {recording ? formatTime(seconds) : "00:00"}
          </span>
          <span className="h-2 w-24 overflow-hidden rounded-full bg-white/10">
            <span
              className="block h-full bg-amber-300"
              style={{ width: `${recording ? level : 0}%` }}
            />
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-2 text-sm text-stone-300">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={captureGame}
              onChange={(event) => setCaptureGame(event.target.checked)}
              disabled={recording}
            />
            Писать звук игры вместе с микрофоном
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allowGpu}
              onChange={(event) => setAllowGpu(event.target.checked)}
            />
            Игра закрыта, модели можно занять видеокарту
          </label>
        </div>

        {!compact && (
          <p className="mt-3 text-xs leading-5 text-stone-400">
            Пока открыт RAGE Multiplayer, модель работает на процессоре и не забирает видеопамять.
            Для звука игры выберите экран или окно и включите передачу звука.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#1a1712] p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-stone-100">Расшифровка</h3>
          <button
            type="button"
            className="text-xs text-amber-200 hover:text-amber-100"
            onClick={() => {
              setTranscript(DEMO_TRANSCRIPT);
              setAnalysis(null);
            }}
          >
            Подставить пример
          </button>
        </div>
        <textarea
          value={transcript}
          onChange={(event) => setTranscript(event.target.value)}
          rows={compact ? 4 : 6}
          placeholder="Здесь появится текст записи. Его можно поправить до разбора."
          className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm leading-6 text-stone-100 outline-none focus-visible:border-amber-200/40 focus-visible:ring-2 focus-visible:ring-amber-200/40"
        />
        <div className="mt-3">
          <Button
            variant="secondary"
            onClick={() => void analyze()}
            disabled={Boolean(busy) || recording || transcript.trim().length < 12}
          >
            Разобрать текст
          </Button>
        </div>
      </section>

      {busy && <p className="text-sm text-amber-100">{busy}</p>}
      {notice && <p className="text-sm text-stone-300">{notice}</p>}
      {error && <p className="text-sm text-red-300">{error}</p>}

      {analysis && (
        <section className="space-y-3">
          <div className="rounded-2xl border border-amber-200/20 bg-amber-200/5 p-4">
            <p className="text-xs text-amber-200/80">
              {analysis.mode === "model"
                ? `Разбор модели ${analysis.model}`
                : "Предварительный поиск, модель не участвовала"}
            </p>
            <p className="mt-2 text-sm leading-6 text-stone-100">{analysis.summary}</p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-stone-100">Какие статьи ставить</h3>
            {analysis.charges.length === 0 && (
              <p className="text-sm text-stone-400">Подходящих статей по этой записи нет.</p>
            )}
            {analysis.charges.map((charge) => (
              <article key={charge.number} className="rounded-2xl border border-white/10 bg-[#1a1712] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link
                    href={articleHref(charge.slug, charge.number)}
                    className="font-medium text-amber-100 hover:underline"
                  >
                    ст. {charge.number}
                  </Link>
                  <span className="text-xs text-stone-400">
                    {charge.kind} · {charge.confidence}
                  </span>
                </div>
                <p className="mt-1 text-sm text-stone-200">{charge.title}</p>
                {charge.sanction && (
                  <p className="mt-1 text-xs text-stone-400">{charge.sanction}</p>
                )}
                <p className="mt-2 text-sm leading-6 text-stone-300">{charge.reason}</p>
              </article>
            ))}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-stone-100">Связанные нормы</h3>
            {analysis.related.map((item) => (
              <article key={`${item.number}-${item.relation}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <Link
                  href={articleHref(item.slug, item.number)}
                  className="text-sm text-amber-100 hover:underline"
                >
                  ст. {item.number}
                </Link>
                <p className="text-xs text-stone-400">{item.relation}</p>
                <p className="mt-1 text-sm leading-6 text-stone-300">{item.why}</p>
              </article>
            ))}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#1a1712] p-4">
            <h3 className="text-sm font-medium text-stone-100">Порядок задержания</h3>
            <ul className="mt-2 space-y-1 text-sm text-stone-300">
              {analysis.procedure.map((item) => (
                <li key={item.item}>
                  {item.item}: {item.status}
                </li>
              ))}
            </ul>
          </div>

          {analysis.missingFacts.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#1a1712] p-4">
              <h3 className="text-sm font-medium text-stone-100">Чего не хватает</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-300">
                {analysis.missingFacts.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs leading-5 text-stone-500">{analysis.caution}</p>
        </section>
      )}
    </div>
  );
}
