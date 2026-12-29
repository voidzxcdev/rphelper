import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { SearchBox } from "@/components/search-box";
import { getIndex, searchLegislation } from "@/lib/legislation";
import { CATEGORY_LABELS } from "@/lib/legislation-meta";

async function SearchResults({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();

  if (query.length < 2) {
    return (
      <div className="space-y-4">
        <div className="sm:hidden">
          <SearchBox initialQuery={query} />
        </div>
        <p className="text-sm text-stone-400">
          Введите минимум два символа: номер статьи, название закона или фрагмент текста.
        </p>
      </div>
    );
  }

  const hits = await searchLegislation(query);
  return (
    <div className="space-y-4">
      <div className="sm:hidden">
        <SearchBox initialQuery={query} />
      </div>
      {!hits.length ? (
        <p className="text-sm text-stone-300">
          По запросу «{query}» ничего не найдено. Попробуйте номер статьи или более короткую формулировку.
        </p>
      ) : (
        <ul className="space-y-3">
          {hits.map((hit, index) => (
            <li key={`${hit.slug}-${hit.number ?? "doc"}-${index}`}>
              <Link
                href={
                  hit.number
                    ? `/docs/${hit.slug}#st-${hit.number.replaceAll(".", "-")}`
                    : `/docs/${hit.slug}`
                }
                className="block rounded-2xl border border-white/10 bg-white/[0.03] p-4 hover:border-amber-200/30"
              >
                <p className="text-xs tracking-wide text-amber-200/80 uppercase">
                  {CATEGORY_LABELS[hit.category]} · {hit.title}
                  {hit.number ? ` · ст. ${hit.number}` : ""}
                </p>
                <p className="mt-2 text-sm leading-6 text-stone-200">{hit.snippet}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const documents = await getIndex();

  return (
    <AppShell documents={documents}>
      <div className="rounded-3xl border border-white/10 bg-[#1a1712] p-5 sm:p-8">
        <h2 className="font-heading text-3xl text-stone-50">Поиск</h2>
        <div className="mt-6">
          <Suspense fallback={<p className="text-sm text-stone-400">Ищем по базе…</p>}>
            <SearchResults searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}
