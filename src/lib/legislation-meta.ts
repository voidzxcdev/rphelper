export type Article = {
  number: string | null;
  heading: string | null;
  text: string;
};

export type LegislationDocument = {
  id: string;
  slug: string;
  title: string;
  category: "constitution" | "code" | "law" | "charter" | "other";
  catalog_url: string;
  forum_url: string | null;
  updated: string | null;
  body: string;
  articles: Article[];
  char_count: number;
};

export type DocumentIndexItem = {
  id: string;
  slug: string;
  title: string;
  category: LegislationDocument["category"];
  forum_url: string | null;
  catalog_url: string;
  updated: string | null;
  article_count: number;
  char_count: number;
};

export type LegislationDatabase = {
  server: string;
  forum: string;
  collected_at: string;
  document_count: number;
  article_count: number;
  documents: LegislationDocument[];
  notes: string[];
};

export const CATEGORY_LABELS: Record<LegislationDocument["category"], string> = {
  constitution: "Конституция",
  code: "Кодексы",
  law: "Законы",
  charter: "Уставы",
  other: "Прочее",
};

export function articleAnchor(number: string | null, index: number) {
  return number ? `st-${number.replaceAll(".", "-")}` : `block-${index}`;
}
