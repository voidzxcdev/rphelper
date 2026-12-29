import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { LawText } from "@/components/law-text";
import { Badge } from "@/components/ui/badge";
import { getDocument, getIndex } from "@/lib/legislation";
import { CATEGORY_LABELS } from "@/lib/legislation-meta";

export async function generateStaticParams() {
  const documents = await getIndex();
  return documents.map((doc) => ({ slug: doc.slug }));
}

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [documents, document] = await Promise.all([getIndex(), getDocument(slug)]);
  if (!document) notFound();

  return (
    <AppShell documents={documents} activeSlug={document.slug}>
      <div className="rounded-3xl border border-white/10 bg-[#1a1712] p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{CATEGORY_LABELS[document.category]}</Badge>
          <Badge variant="outline">{document.articles.length} статей</Badge>
        </div>
        <h2 className="mt-4 font-heading text-3xl text-stone-50">{document.title}</h2>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {document.forum_url ? (
            <a
              href={document.forum_url}
              target="_blank"
              rel="noreferrer"
              className="text-amber-200 underline-offset-4 hover:underline"
            >
              Оригинал на форуме
            </a>
          ) : null}
          <Link href="/history" className="text-stone-400 hover:text-amber-100">
            История изменений
          </Link>
        </div>
        <div className="mt-8">
          <LawText body={document.body} />
        </div>
      </div>
    </AppShell>
  );
}
