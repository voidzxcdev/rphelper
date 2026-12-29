import { getDatabase } from "@/lib/legislation";
import type { ArticleCard, ChargeKind } from "@/lib/arrest-types";

const UK_SLUG = "ugolovno-administrativnyi-kodeks";
const PK_SLUG = "protsessualnyi-kodeks";

const RULE_NUMBERS = ["1.2", "1.3", "1.4", "1.5", "2.4", "2.7", "4.2", "4.4", "4.8", "5.7"];

type LexiconRule = {
  articles: string[];
  patterns: RegExp[];
  boost: number;
};

const LEXICON: LexiconRule[] = [
  { articles: ["6.1"], patterns: [/побо/, /избил/, /ударил/, /удары/, /телесн/], boost: 8 },
  { articles: ["6.1.1"], patterns: [/ножом/, /битой/, /оружием.*(удар|ранен)/, /ранен.*оруж/], boost: 8 },
  { articles: ["6.2"], patterns: [/покушен.*убий/, /пытался убить/, /стрелял.*(убить|в голову)/], boost: 9 },
  { articles: ["6.3"], patterns: [/убил/, /убийство/, /застрелил/, /труп/], boost: 9 },
  { articles: ["6.5"], patterns: [/угрожа.*(сотрудник|коп|офицер|шериф)/], boost: 7 },
  { articles: ["6.8"], patterns: [/угрожа.*(убить|расправ|убью)/], boost: 7 },
  { articles: ["7.1"], patterns: [/похит/, /связал/, /удерживал/, /увез насильно/], boost: 8 },
  { articles: ["7.7"], patterns: [/оскорб/, /унизил/], boost: 5 },
  { articles: ["9.2"], patterns: [/проник.*дом/, /влез.*дом/, /чужое жилье/, /чужое жильё/], boost: 7 },
  { articles: ["10.1"], patterns: [/краж/, /украл/, /стащил/, /тайно забрал/], boost: 7 },
  { articles: ["10.2"], patterns: [/мошен/, /обманул/, /развел на деньги/, /развёл/], boost: 7 },
  { articles: ["10.3"], patterns: [/грабеж/, /грабёж/, /открыто забрал/, /вырвал сумк/], boost: 8 },
  { articles: ["10.4"], patterns: [/разбой/, /напал.*(забрать|ограб)/], boost: 8 },
  { articles: ["10.5"], patterns: [/угон/, /угнал/, /угнать/], boost: 9 },
  { articles: ["10.6"], patterns: [/разбил.*(машин|авто|имуществ)/, /повредил.*(машин|имуществ)/, /поджег машин/, /поджёг/], boost: 6 },
  { articles: ["12.5"], patterns: [/беспорядк/, /погром/], boost: 7 },
  { articles: ["12.6"], patterns: [/хулиган/, /мат в обществен/, /нарушил порядок/], boost: 5 },
  { articles: ["12.7", "12.7.1", "12.7.2"], patterns: [/проник.*(участок|объект|территори|участок)/, /закрыт.*территор/], boost: 6 },
  { articles: ["12.8"], patterns: [/оружи/, /ствол/, /пистолет/, /автомат/, /винтовк/, /дробовик/, /патрон/, /без лиценз/], boost: 12 },
  { articles: ["12.8.1"], patterns: [/нож в руках/, /бита в руках/, /холодн.*оруж/], boost: 7 },
  { articles: ["12.9"], patterns: [/взрывчат/, /гранат/, /бомб/], boost: 8 },
  { articles: ["13.1", "13.2", "13.2.1"], patterns: [/наркот/, /косяк/, /травк/, /марихуан/, /спайс/, /метамфет/, /кокаин/, /spank/], boost: 8 },
  { articles: ["13.4"], patterns: [/маск/, /скрыл лиц/, /шлем.*визор/, /без верхней одежд/, /бронежилет/], boost: 6 },
  { articles: ["13.5"], patterns: [/контрабанд/, /нелегал.*товар/], boost: 6 },
  { articles: ["15.3", "17.12"], patterns: [/выдал себя за/, /фальшив.*жетон/, /притворился сотрудник/], boost: 7 },
  { articles: ["15.5"], patterns: [/взятк/, /предложил денег сотрудник/], boost: 8 },
  { articles: ["16.14"], patterns: [/не явился/, /скрылся от следств/, /сменил фамили/], boost: 6 },
  { articles: ["16.17", "16.18"], patterns: [/мешал задержан/, /вмешал.*задержан/, /отбил задержан/], boost: 7 },
  { articles: ["17.1"], patterns: [/стрелял в сотрудник/, /напал на сотрудник.*оруж/, /покушал.*жизн.*сотрудник/], boost: 9 },
  { articles: ["17.2"], patterns: [/толкнул сотрудник/, /ударил сотрудник/, /ударил напарник/, /ударил копа/, /напал на копа/, /напал на сотрудник/, /сопротивлял/], boost: 10 },
  { articles: ["17.3"], patterns: [/оскорбил сотрудник/, /оскорбил копа/, /послал сотрудник/], boost: 7 },
  { articles: ["17.4", "17.11", "17.13"], patterns: [/поддельн/, /фальшив.*документ/, /чужой паспорт/], boost: 7 },
  { articles: ["17.6"], patterns: [/не подчинил/, /не отреагир/, /отказался выполнить/, /не выполнил требован/, /убежа/, /скрыться/, /ушел от сотрудник/, /ушёл/, /бросить оружие/], boost: 10 },
  { articles: ["17.8"], patterns: [/укрыл/, /спрятал преступник/], boost: 6 },
];

const STOP = new Set([
  "статья",
  "статьи",
  "кодекса",
  "штата",
  "либо",
  "если",
  "лицо",
  "лица",
  "также",
  "после",
  "этого",
  "быть",
  "было",
  "были",
  "есть",
  "этот",
  "этого",
  "который",
  "которая",
  "которые",
  "свободы",
  "лишения",
  "штраф",
  "суток",
  "региональный",
  "федеральный",
]);

export type KnowledgeBase = {
  charges: ArticleCard[];
  rules: ArticleCard[];
  procedure: ArticleCard[];
  byKey: Map<string, ArticleCard>;
};

let cached: KnowledgeBase | null = null;

export function normalize(value: string) {
  return value.toLowerCase().replaceAll("ё", "е");
}

function kindOf(text: string): ChargeKind {
  const head = text.slice(0, 80);
  if (/\[У\]/i.test(head)) return "уголовная";
  if (/\[(?:А|A)\]/i.test(head)) return "административная";
  return "норма";
}

function dispositionOf(text: string) {
  return text.split(/Комментарий законодателя/i)[0] ?? text;
}

function titleOf(number: string, text: string) {
  const compact = dispositionOf(text).replace(/\s+/g, " ").trim();
  const withoutNumber = compact.replace(
    new RegExp(`^${number.replaceAll(".", "\\.")}\\.?\\s*`),
    "",
  );
  const cleaned = withoutNumber
    .replace(/\[(?:У|А|A)\]/gi, "")
    .replace(/\*+/g, "")
    .replace(/^\([^)]*\)\s*/, "")
    .replace(/^\.\s*/, "")
    .trim();
  const sentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
  return sentence.replace(/\s*\(См\..*$/i, "").slice(0, 180);
}

function sanctionOf(text: string) {
  const compact = dispositionOf(text).replace(/\s+/g, " ");
  const match = compact.match(
    /((?:от\s+\d+\s+до\s+\d+|до\s+\d+)\s+(?:лет|суток)(?:\s+лишения свободы|\s+ограничения свободы)?|штраф(?:\s+до)?\s*[\d.\s]*\$?)/i,
  );
  return match?.[1]?.trim() ?? "";
}

function toCard(
  slug: string,
  documentTitle: string,
  number: string,
  text: string,
): ArticleCard {
  return {
    slug,
    documentTitle,
    number,
    title: titleOf(number, text),
    kind: kindOf(text),
    sanction: sanctionOf(text),
    text: text.replace(/\s+/g, " ").trim(),
  };
}

export async function getKnowledgeBase(): Promise<KnowledgeBase> {
  if (cached) return cached;
  const db = await getDatabase();
  const uk = db.documents.find((doc) => doc.slug === UK_SLUG);
  const pk = db.documents.find((doc) => doc.slug === PK_SLUG);
  if (!uk || !pk) {
    throw new Error("В базе нет уголовно-административного или процессуального кодекса.");
  }

  const charges: ArticleCard[] = [];
  const rules: ArticleCard[] = [];
  for (const article of uk.articles) {
    if (!article.number) continue;
    const card = toCard(uk.slug, uk.title, article.number, article.text);
    if (card.kind === "норма") {
      if (RULE_NUMBERS.includes(article.number)) rules.push(card);
      continue;
    }
    charges.push(card);
  }

  const procedure = pk.articles
    .filter((article) => article.number)
    .map((article) =>
      toCard(pk.slug, pk.title, article.number as string, article.text),
    );

  const byKey = new Map<string, ArticleCard>();
  for (const card of [...charges, ...rules, ...procedure]) {
    byKey.set(`${card.slug}:${card.number}`, card);
  }

  cached = { charges, rules, procedure, byKey };
  return cached;
}

function tokens(text: string) {
  return normalize(text)
    .split(/[^a-zа-я0-9]+/)
    .filter((token) => token.length >= 4 && !STOP.has(token));
}

function documentFrequency(cards: ArticleCard[]) {
  const freq = new Map<string, number>();
  for (const card of cards) {
    for (const token of new Set(tokens(`${card.title} ${card.text}`))) {
      freq.set(token, (freq.get(token) ?? 0) + 1);
    }
  }
  return freq;
}

export function mentionedNumbers(transcript: string) {
  const found = new Set<string>();
  const pattern = /(?:стать[ьяеийю]\s*|ст\.\s*)?(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)/gi;
  for (const match of transcript.matchAll(pattern)) {
    found.add(match[1]);
  }
  return found;
}

export type Retrieved = {
  candidates: ArticleCard[];
  rules: ArticleCard[];
  procedure: ArticleCard[];
  scores: Record<string, number>;
};

export async function retrieveForTranscript(transcript: string): Promise<Retrieved> {
  const kb = await getKnowledgeBase();
  const haystack = normalize(transcript);
  const queryTokens = tokens(transcript);
  const freq = documentFrequency(kb.charges);
  const mentioned = mentionedNumbers(transcript);
  const scores = new Map<string, number>();

  for (const card of kb.charges) {
    let score = 0;
    const cardTokens = new Set(tokens(`${card.title} ${dispositionOf(card.text)}`));
    for (const token of queryTokens) {
      if (!cardTokens.has(token)) continue;
      const df = freq.get(token) ?? 1;
      if (df > 18) continue;
      score += df <= 3 ? 3 : 1.4;
    }
    if (mentioned.has(card.number)) score += 24;
    scores.set(card.number, score);
  }

  for (const rule of LEXICON) {
    if (!rule.patterns.some((pattern) => pattern.test(haystack))) continue;
    for (const number of rule.articles) {
      scores.set(number, (scores.get(number) ?? 0) + rule.boost);
    }
  }

  const ranked = kb.charges
    .map((card) => ({ card, score: scores.get(card.number) ?? 0 }))
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  const candidates = ranked.map((item) => item.card);
  const scoreRecord: Record<string, number> = {};
  for (const item of ranked) scoreRecord[item.card.number] = item.score;

  const procedure = kb.procedure.filter((card) =>
    /порядок задержания|правило миранды|скрывает свою личность|может быть задержано по подозрению/i.test(
      card.text,
    ),
  );

  return {
    candidates,
    rules: kb.rules,
    procedure: procedure.slice(0, 6),
    scores: scoreRecord,
  };
}

export function linkedArticles(card: ArticleCard, pool: ArticleCard[]) {
  const refs = new Set<string>();
  const pattern = /(?:стать[ьяеийю]|ст\.)\s*(\d{1,2}(?:\.\d{1,2}){0,2})/gi;
  for (const match of card.text.matchAll(pattern)) refs.add(match[1]);
  return pool.filter((item) => item.number !== card.number && refs.has(item.number));
}

export const PROCEDURE_CHECKS: { item: string; patterns: RegExp[] }[] = [
  { item: "Наручники", patterns: [/наручник/, /заковал/] },
  { item: "Представление и знаки", patterns: [/представил/, /жетон/, /удостоверен/, /нашивк/, /бейдж/] },
  { item: "Время задержания", patterns: [/время задержан/, /\d{1,2}[:.]\d{2}/] },
  { item: "Первичный обыск", patterns: [/обыск/, /обыскал/] },
  { item: "Правило Миранды", patterns: [/миранд/, /право хранить молчание/, /имеете право/] },
  { item: "Статьи задержания названы", patterns: [/стать/, /подозреваетесь/, /задержаны по/] },
  { item: "Вопрос про адвоката и звонок", patterns: [/адвокат/, /телефонн.*звон/, /позвонить/] },
];
