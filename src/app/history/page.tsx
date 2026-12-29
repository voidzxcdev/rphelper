import { AppShell } from "@/components/app-shell";
import { getChangeRegistryText, getHistoryText, getIndex } from "@/lib/legislation";

export default async function HistoryPage() {
  const [documents, history, registry] = await Promise.all([
    getIndex(),
    getHistoryText(),
    getChangeRegistryText(),
  ]);

  return (
    <AppShell documents={documents}>
      <div className="space-y-6">
        <section className="rounded-3xl border border-white/10 bg-[#1a1712] p-5 sm:p-8">
          <h2 className="font-heading text-3xl text-stone-50">История изменений</h2>
          <pre className="mt-5 whitespace-pre-wrap font-sans text-sm leading-7 text-stone-300">
            {history}
          </pre>
        </section>
        <section className="rounded-3xl border border-white/10 bg-[#1a1712] p-5 sm:p-8">
          <h2 className="font-heading text-2xl text-stone-50">
            Реестр изменений с форума Rockford
          </h2>
          <pre className="mt-5 max-h-[70vh] overflow-auto whitespace-pre-wrap font-sans text-sm leading-7 text-stone-300">
            {registry}
          </pre>
        </section>
      </div>
    </AppShell>
  );
}
