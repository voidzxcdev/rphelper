import {
  PROCEDURE_CHECKS,
  getKnowledgeBase,
  linkedArticles,
  normalize,
  retrieveForTranscript,
} from "@/lib/arrest-kb";
import type {
  ArrestAnalysis,
  ArticleCard,
  ChargeSuggestion,
  ProcedureCheck,
  RelatedArticle,
} from "@/lib/arrest-types";
import { chatLocalModel, findLocalModel } from "@/lib/local-model";

function clip(text: string, limit: number) {
  return text.length <= limit ? text : `${text.slice(0, limit)}…`;
}

function procedureFromTranscript(transcript: string): ProcedureCheck[] {
  const haystack = normalize(transcript);
  return PROCEDURE_CHECKS.map((check) => {
    const heard = check.patterns.some((pattern) => pattern.test(haystack));
    return {
      item: check.item,
      status: heard ? "прозвучало" : "не найдено",
      note: heard
        ? "В записи есть признаки этого шага."
        : "В расшифровке этот шаг не прозвучал. Проверьте видеофиксацию.",
    };
  });
}

function searchFallback(
  transcript: string,
  candidates: ArticleCard[],
  rules: ArticleCard[],
  scores: Record<string, number>,
): ArrestAnalysis {
  const charges: ChargeSuggestion[] = candidates.slice(0, 6).map((card) => ({
    number: card.number,
    title: card.title,
    kind: card.kind,
    sanction: card.sanction,
    reason: "Статья найдена по словам из записи и тексту кодекса. Это предварительный отбор, модель ещё не сверяла состав.",
    confidence: (scores[card.number] ?? 0) >= 10 ? "средняя" : "низкая",
    slug: card.slug,
  }));

  const related: RelatedArticle[] = [];
  const pool = [...candidates, ...rules];
  for (const card of candidates.slice(0, 6)) {
    for (const linked of linkedArticles(card, pool)) {
      if (related.some((item) => item.number === linked.number)) continue;
      related.push({
        number: linked.number,
        title: linked.title,
        relation: `упоминается в ст. ${card.number}`,
        why: `Текст статьи ${card.number} прямо отсылает к статье ${linked.number}.`,
        slug: linked.slug,
      });
    }
  }
  for (const rule of rules.filter((item) => ["1.3", "1.5", "4.4"].includes(item.number))) {
    related.push({
      number: rule.number,
      title: rule.title,
      relation: "общее правило квалификации",
      why: rule.number === "1.3"
        ? "Если в записи несколько разных деяний, их квалифицируют в совокупности."
        : rule.number === "1.5"
          ? "Одно и то же деяние нельзя ставить сразу по двум статьям."
          : "Группа лиц и иные отягчающие обстоятельства смотрят отдельно от самой статьи.",
      slug: rule.slug,
    });
  }

  return {
    mode: "search",
    model: null,
    backend: null,
    summary: candidates.length
      ? "Локальная модель не запущена. Ниже статьи, которые база нашла по записи. Запустите Qwen3.5 4B, чтобы она отобрала состав и отбросила лишнее."
      : "По записи не нашлось явных статей. Допишите, что именно сделал задержанный, и повторите разбор.",
    charges,
    related,
    procedure: procedureFromTranscript(transcript),
    missingFacts: candidates.length
      ? ["Нужна сверка состава локальной моделью: поиск не отличает похожие статьи."]
      : ["В записи мало фактов: действие, предмет, насилие, оружие, отказ выполнить требование."],
    caution:
      "Это подсказка по законодательству Rockford, решение о статьях принимает сотрудник. Одно деяние нельзя квалифицировать дважды.",
    candidates: candidates.map((card) => ({
      ...card,
      text: card.text.split(/Комментарий законодателя/i)[0]?.trim() ?? card.text,
    })),
  };
}

function extractJson(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced?.[1] ?? text;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(source.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function confidenceOf(value: unknown): ChargeSuggestion["confidence"] {
  const text = asString(value).toLowerCase();
  if (text.startsWith("выс")) return "высокая";
  if (text.startsWith("низ")) return "низкая";
  return "средняя";
}

function buildPrompt(transcript: string, candidates: ArticleCard[], rules: ArticleCard[], procedure: ArticleCard[]) {
  const pack = (cards: ArticleCard[], limit: number) =>
    cards
      .map(
        (card) =>
          `ст. ${card.number} [${card.kind}] ${clip(card.text.split(/Комментарий законодателя/i)[0] ?? card.text, limit)}${card.sanction ? ` | санкция: ${card.sanction}` : ""}`,
      )
      .join("\n\n");

  return `Ты помощник сотрудника на сервере GTA 5 RP Rockford. По расшифровке задержания выбери статьи только из списка ниже.
Правила:
- Можно указать несколько статей, если это разные деяния.
- Одно деяние нельзя ставить по двум статьям (ст. 1.5).
- Если деяний несколько, отметь совокупность (ст. 1.3).
- Не выдумывай статьи, которых нет в списке.
- Если факта не хватает, не ставь статью, а напиши, чего не хватает.
- Насилие против сотрудника при исполнении — это 17.2, а не общая статья 6.1.
- Маска и скрытое лицо — статья 13.4, если она есть в списке.
- Если назван наркотик, но не назван вес, не выбирай статью по граммам.
- Не рассуждай. Сразу верни короткий JSON.

Расшифровка:
${clip(transcript, 1800)}

Кандидаты:
${pack(candidates.slice(0, 8), 320)}

Общие нормы:
${pack(rules.filter((card) => ["1.3", "1.4", "1.5", "4.4"].includes(card.number)), 180)}

Процедура:
${pack(procedure.slice(0, 4), 160)}

Формат:
{
  "summary": "одно предложение",
  "charges": [{"number":"12.8","reason":"до 15 слов","confidence":"высокая"}],
  "related": [{"number":"1.3","relation":"совокупность","why":"до 12 слов"}],
  "missingFacts": ["чего не хватает"],
  "caution": "на что сотруднику обратить внимание"
}`;
}

export async function analyzeArrest(transcript: string, allowGpu: boolean): Promise<ArrestAnalysis> {
  const clean = transcript.trim();
  if (clean.length < 12) {
    throw new Error("Слишком короткая запись. Нужна расшифровка того, что произошло при задержании.");
  }

  const retrieved = await retrieveForTranscript(clean);
  const fallback = searchFallback(clean, retrieved.candidates, retrieved.rules, retrieved.scores);
  const endpoint = await findLocalModel();
  if (!endpoint || retrieved.candidates.length === 0) {
    return fallback;
  }

  try {
    const raw = await chatLocalModel(
      endpoint,
      [
        {
          role: "system",
          content:
            "Ты юридический помощник Rockford RP. Отвечай только JSON. Не используй статьи вне переданного списка.",
        },
        {
          role: "user",
          content: buildPrompt(clean, retrieved.candidates, retrieved.rules, retrieved.procedure),
        },
      ],
      allowGpu,
    );
    const parsed = extractJson(raw);
    if (!parsed) {
      return {
        ...fallback,
        summary: "Модель ответила неразборчиво. Показан предварительный поиск по базе.",
      };
    }

    const kb = await getKnowledgeBase();
    const allowed = new Map<string, ArticleCard>();
    for (const card of [...retrieved.candidates, ...retrieved.rules, ...kb.charges, ...kb.rules]) {
      allowed.set(card.number, card);
    }

    const charges: ChargeSuggestion[] = [];
    const chargeRows = Array.isArray(parsed.charges) ? parsed.charges : [];
    for (const row of chargeRows) {
      if (!row || typeof row !== "object") continue;
      const number = asString((row as { number?: unknown }).number);
      const card = retrieved.candidates.find((item) => item.number === number);
      if (!card || card.kind === "норма") continue;
      if (charges.some((item) => item.number === number)) continue;
      charges.push({
        number: card.number,
        title: card.title,
        kind: card.kind,
        sanction: card.sanction,
        reason: asString((row as { reason?: unknown }).reason) || "Модель указала эту статью по фактам записи.",
        confidence: confidenceOf((row as { confidence?: unknown }).confidence),
        slug: card.slug,
      });
    }

    const related: RelatedArticle[] = [];
    const relatedRows = Array.isArray(parsed.related) ? parsed.related : [];
    for (const row of relatedRows) {
      if (!row || typeof row !== "object") continue;
      const number = asString((row as { number?: unknown }).number);
      const card = allowed.get(number);
      if (!card) continue;
      if (related.some((item) => item.number === number)) continue;
      related.push({
        number: card.number,
        title: card.title,
        relation: asString((row as { relation?: unknown }).relation) || "связанная норма",
        why: asString((row as { why?: unknown }).why) || "Модель связала эту норму с выбранными статьями.",
        slug: card.slug,
      });
    }

    if (charges.length >= 2 && !related.some((item) => item.number === "1.3")) {
      const rule = retrieved.rules.find((item) => item.number === "1.3");
      if (rule) {
        related.unshift({
          number: rule.number,
          title: rule.title,
          relation: "совокупность",
          why: "Выбрано несколько статей, поэтому деяния смотрят в совокупности.",
          slug: rule.slug,
        });
      }
    }
    if (charges.length > 0 && !related.some((item) => item.number === "1.5")) {
      const rule = retrieved.rules.find((item) => item.number === "1.5");
      if (rule) {
        related.push({
          number: rule.number,
          title: rule.title,
          relation: "запрет двойной квалификации",
          why: "Одно деяние нельзя закрыть двумя статьями сразу.",
          slug: rule.slug,
        });
      }
    }

    const missing = Array.isArray(parsed.missingFacts)
      ? parsed.missingFacts.map(asString).filter(Boolean).slice(0, 6)
      : [];

    const weightKnown = /\d+\s*(?:г|гр|грамм)/i.test(clean);
    if (!weightKnown) {
      const heavy = charges.filter((item) => item.number === "13.2" || item.number === "13.2.1");
      if (heavy.length) {
        for (const item of heavy) {
          const index = charges.findIndex((charge) => charge.number === item.number);
          if (index >= 0) charges.splice(index, 1);
        }
        missing.push("Вес наркотика в записи не назван, поэтому статья по граммам не выбрана.");
      }
    }

    const officerViolence = /(ударил|толкнул|напал).{0,40}(сотрудник|напарник|коп|офицер|полиц)/i.test(
      normalize(clean),
    );
    if (officerViolence && charges.some((item) => item.number === "6.1")) {
      const special = retrieved.candidates.find((item) => item.number === "17.2");
      const index = charges.findIndex((item) => item.number === "6.1");
      if (special && index >= 0 && !charges.some((item) => item.number === "17.2")) {
        charges[index] = {
          number: special.number,
          title: special.title,
          kind: special.kind,
          sanction: special.sanction,
          reason:
            "Насилие было против сотрудника при исполнении, поэтому применяется специальная статья 17.2, а не общая статья 6.1.",
          confidence: "высокая",
          slug: special.slug,
        };
      } else if (index >= 0) {
        charges.splice(index, 1);
      }
    }

    const modelCaution = asString(parsed.caution);
    const cautionConflicts =
      charges.some((item) => item.number === "17.2") && /6\.1/.test(modelCaution);

    return {
      mode: "model",
      model: endpoint.model,
      backend: endpoint.backend,
      summary: asString(parsed.summary) || "Модель разобрала запись по базе Rockford.",
      charges: charges.length ? charges : fallback.charges,
      related: related.length ? related : fallback.related,
      procedure: procedureFromTranscript(clean),
      missingFacts: missing,
      caution: cautionConflicts || !modelCaution
        ? "Подсказка по законодательству Rockford. Решение о статьях принимает сотрудник. Одно деяние нельзя квалифицировать двумя статьями."
        : modelCaution,
      candidates: retrieved.candidates.map((card) => ({
        ...card,
        text: card.text.split(/Комментарий законодателя/i)[0]?.trim() ?? card.text,
      })),
    };
  } catch {
    return {
      ...fallback,
      summary: "Локальная модель не ответила. Показан предварительный поиск по базе законов.",
    };
  }
}
