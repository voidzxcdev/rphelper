type ChatMessage = { role: "system" | "user"; content: string };

export type ModelEndpoint = {
  backend: "ollama" | "colibri";
  baseUrl: string;
  model: string;
};

const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const COLIBRI_URL = process.env.COLIBRI_URL ?? "http://127.0.0.1:8000";
const PREFERRED = process.env.ARREST_MODEL ?? "qwen3.5:4b";

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickModel(names: string[]) {
  const preferred = names.find((name) => name === PREFERRED || name.startsWith(`${PREFERRED}`));
  if (preferred) return preferred;
  const qwen = names.find((name) => /qwen3\.5.*4b|qwen3\.5-4b/i.test(name));
  return qwen ?? names[0] ?? null;
}

export async function findLocalModel(): Promise<ModelEndpoint | null> {
  const ollama = (await fetchJson(`${OLLAMA_URL}/api/tags`)) as
    | { models?: { name?: string }[] }
    | null;
  const ollamaNames = (ollama?.models ?? [])
    .map((item) => item.name)
    .filter((name): name is string => Boolean(name));
  const ollamaModel = pickModel(ollamaNames);
  if (ollamaModel) {
    return { backend: "ollama", baseUrl: OLLAMA_URL, model: ollamaModel };
  }

  const colibri = (await fetchJson(`${COLIBRI_URL}/v1/models`)) as
    | { data?: { id?: string }[] }
    | null;
  const colibriNames = (colibri?.data ?? [])
    .map((item) => item.id)
    .filter((name): name is string => Boolean(name));
  const colibriModel = pickModel(colibriNames);
  if (colibriModel) {
    return { backend: "colibri", baseUrl: COLIBRI_URL, model: colibriModel };
  }

  return null;
}

function stripThink(text: string) {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

export async function chatLocalModel(
  endpoint: ModelEndpoint,
  messages: ChatMessage[],
  allowGpu: boolean,
) {
  if (endpoint.backend === "ollama") {
    const payload = {
      model: endpoint.model,
      stream: false,
      think: false,
      format: "json",
      messages,
      options: {
        temperature: 0.1,
        num_ctx: 4096,
        num_predict: 700,
        num_gpu: allowGpu ? 99 : 0,
      },
    };
    const data = (await fetchJson(
      `${endpoint.baseUrl}/api/chat`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      240_000,
    )) as { message?: { content?: string } } | null;
    const content = data?.message?.content;
    if (!content) throw new Error("Ollama не вернула ответ.");
    return stripThink(content);
  }

  const data = (await fetchJson(
    `${endpoint.baseUrl}/v1/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: endpoint.model,
        temperature: 0.2,
        messages,
      }),
    },
    180_000,
  )) as { choices?: { message?: { content?: string } }[] } | null;
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("Colibri не вернула ответ.");
  return stripThink(content);
}
