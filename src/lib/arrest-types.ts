export type ChargeKind = "уголовная" | "административная" | "норма";

export type ArticleCard = {
  slug: string;
  documentTitle: string;
  number: string;
  title: string;
  kind: ChargeKind;
  sanction: string;
  text: string;
};

export type ChargeSuggestion = {
  number: string;
  title: string;
  kind: ChargeKind;
  sanction: string;
  reason: string;
  confidence: "высокая" | "средняя" | "низкая";
  slug: string;
};

export type RelatedArticle = {
  number: string;
  title: string;
  relation: string;
  why: string;
  slug: string;
};

export type ProcedureCheck = {
  item: string;
  status: "прозвучало" | "не найдено" | "неясно";
  note: string;
};

export type ArrestAnalysis = {
  mode: "model" | "search";
  model: string | null;
  backend: string | null;
  summary: string;
  charges: ChargeSuggestion[];
  related: RelatedArticle[];
  procedure: ProcedureCheck[];
  missingFacts: string[];
  caution: string;
  candidates: ArticleCard[];
};

export type ArrestStatus = {
  modelReady: boolean;
  backend: string | null;
  model: string | null;
  whisperReady: boolean;
  detail: string;
};
