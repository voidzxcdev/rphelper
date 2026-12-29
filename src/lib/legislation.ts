import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import type {
  DocumentIndexItem,
  LegislationDatabase,
  LegislationDocument,
} from "@/lib/legislation-meta";

export type { DocumentIndexItem, LegislationDatabase, LegislationDocument };

const DATA_DIR = path.join(process.cwd(), "data");

export async function getDatabase(): Promise<LegislationDatabase> {
  "use cache";
  cacheLife("max");
  const raw = await readFile(path.join(DATA_DIR, "legislation.json"), "utf8");
  return JSON.parse(raw) as LegislationDatabase;
}

export async function getIndex(): Promise<DocumentIndexItem[]> {
  "use cache";
  cacheLife("max");
  const raw = await readFile(path.join(DATA_DIR, "index.json"), "utf8");
  return JSON.parse(raw) as DocumentIndexItem[];
}

export async function getDocument(slug: string) {
  const db = await getDatabase();
  return db.documents.find((doc) => doc.slug === slug) ?? null;
}

export async function getHistoryText() {
  "use cache";
  cacheLife("max");
  return readFile(path.join(DATA_DIR, "history.md"), "utf8");
}

export async function getHandbookText() {
  "use cache";
  cacheLife("max");
  return readFile(path.join(DATA_DIR, "handbook.md"), "utf8");
}

export async function getChangeRegistryText() {
  "use cache";
  cacheLife("max");
  return readFile(path.join(DATA_DIR, "forum-change-registry.md"), "utf8");
}

function normalize(value: string) {
  return value.toLowerCase().replaceAll("ё", "е");
}

export type SearchHit = {
  slug: string;
  title: string;
  category: LegislationDocument["category"];
  number: string | null;
  heading: string | null;
  snippet: string;
};

export async function searchLegislation(query: string, limit = 40): Promise<SearchHit[]> {
  const needle = normalize(query.trim());
  if (needle.length < 2) return [];
  const articleQuery = /^\d+(?:\.\d+)*$/.test(needle);
  const db = await getDatabase();
  const hits: SearchHit[] = [];

  for (const doc of db.documents) {
    if (!articleQuery && normalize(doc.title).includes(needle)) {
      hits.push({
        slug: doc.slug,
        title: doc.title,
        category: doc.category,
        number: null,
        heading: null,
        snippet: doc.body.slice(0, 220).replace(/\s+/g, " "),
      });
    }
    for (const article of doc.articles) {
      const number = article.number ?? "";
      const haystack = normalize(`${article.heading ?? ""} ${article.text}`);
      const matched = articleQuery
        ? number === needle || number.startsWith(`${needle}.`)
        : haystack.includes(needle) || number === needle;
      if (!matched) continue;
      const source = article.text.replace(/\s+/g, " ");
      const at = normalize(source).indexOf(needle);
      const start = Math.max(0, at - 70);
      hits.push({
        slug: doc.slug,
        title: doc.title,
        category: doc.category,
        number: article.number,
        heading: article.heading,
        snippet: `${start > 0 ? "…" : ""}${source.slice(start, start + 220)}${source.length > start + 220 ? "…" : ""}`,
      });
      if (hits.length >= limit) return hits;
    }
  }
  return hits.slice(0, limit);
}
