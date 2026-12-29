import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { getDatabase, getIndex } from "@/lib/legislation";
import { CATEGORY_LABELS, type DocumentIndexItem } from "@/lib/legislation-meta";

const ORDER: DocumentIndexItem["category"][] = [
  "constitution",
  "code",
  "law",
  "charter",
];

export default async function HomePage() {
  const [db, documents] = await Promise.all([getDatabase(), getIndex()]);

  return (
    <AppShell documents={documents}>
      <section className="rounded-3xl border border-white/10 bg-[#1a1712] p-6 sm:p-8">
        <p className="text-sm text-amber-200/80">Сервер Rockford</p>
        <h2 className="mt-2 max-w-2xl font-heading text-3xl leading-tight text-stone-50 sm:text-4xl">
          Все действующие законы, кодексы и уставы в одной базе
        </h2>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-stone-300">
          Здесь собраны полные тексты законодательной базы штата для сервера
          Rockford. Можно открыть документ целиком или найти статью по номеру и
          формулировке.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Badge variant="secondary">{db.document_count} документов</Badge>
          <Badge variant="secondary">{db.article_count} блоков статей</Badge>
          <Badge variant="secondary">Только Rockford</Badge>
        </div>
        <div className="mt-5">
          <Link
            href="/arrest"
            className="inline-flex rounded-lg bg-amber-200 px-3 py-2 text-sm font-medium text-stone-950 hover:bg-amber-100"
          >
            Разбор задержания
          </Link>
        </div>
      </section>

      <div className="mt-8 space-y-8">
        {ORDER.map((category) => {
          const items = documents.filter((doc) => doc.category === category);
          return (
            <section key={category}>
              <h3 className="mb-3 font-heading text-2xl text-amber-100">
                {CATEGORY_LABELS[category]}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((doc) => (
                  <Link
                    key={doc.id}
                    href={`/docs/${doc.slug}`}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-amber-200/30 hover:bg-white/[0.05]"
                  >
                    <p className="font-medium text-stone-50">{doc.title}</p>
                    <p className="mt-2 text-xs text-stone-400">
                      {doc.article_count} статей · {doc.char_count.toLocaleString("ru-RU")} знаков
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </AppShell>
  );
}
