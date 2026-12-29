import { AppShell } from "@/components/app-shell";
import { ArrestConsole } from "@/components/arrest-console";
import { getIndex } from "@/lib/legislation";
import Link from "next/link";

export default async function ArrestPage() {
  const documents = await getIndex();

  return (
    <AppShell documents={documents}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm leading-6 text-stone-300">
          Запись задержания, расшифровка и подбор статей Уголовно-административного кодекса
          Rockford. Оверлей можно открыть отдельным окном поверх игры.
        </p>
        <Link
          href="/overlay"
          className="rounded-lg border border-white/10 px-3 py-2 text-sm text-amber-100 hover:bg-white/5"
        >
          Открыть оверлей
        </Link>
      </div>
      <ArrestConsole />
    </AppShell>
  );
}
