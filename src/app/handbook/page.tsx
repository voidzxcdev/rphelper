import { AppShell } from "@/components/app-shell";
import { getHandbookText, getIndex } from "@/lib/legislation";

export default async function HandbookPage() {
  const [documents, handbook] = await Promise.all([getIndex(), getHandbookText()]);

  return (
    <AppShell documents={documents}>
      <section className="rounded-3xl border border-white/10 bg-[#1a1712] p-5 sm:p-8">
        <h2 className="font-heading text-3xl text-stone-50">Памятка</h2>
        <pre className="mt-5 whitespace-pre-wrap font-sans text-sm leading-7 text-stone-300">
          {handbook}
        </pre>
      </section>
    </AppShell>
  );
}
