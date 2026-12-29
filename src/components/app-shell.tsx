import Link from "next/link";
import { DocumentNav } from "@/components/document-nav";
import { MobileNav } from "@/components/mobile-nav";
import { SearchBox } from "@/components/search-box";
import type { DocumentIndexItem } from "@/lib/legislation-meta";

export function AppShell({
  documents,
  activeSlug,
  children,
}: {
  documents: DocumentIndexItem[];
  activeSlug?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-full bg-[#100e0b] text-stone-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#100e0b]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <MobileNav documents={documents} activeSlug={activeSlug} />
            <Link href="/" className="min-w-0">
              <p className="text-[11px] tracking-[0.18em] text-amber-200/80 uppercase">
                GTA 5 RP · Rockford
              </p>
              <h1 className="truncate font-heading text-lg text-stone-50">
                Законодательная база
              </h1>
            </Link>
            <div className="ml-auto hidden items-center gap-4 text-sm text-stone-400 md:flex">
              <Link href="/history" className="hover:text-amber-100">
                История
              </Link>
              <Link href="/handbook" className="hover:text-amber-100">
                Памятка
              </Link>
              <Link href="/arrest" className="hover:text-amber-100">
                Задержание
              </Link>
            </div>
          </div>
          <SearchBox />
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-32 max-h-[calc(100vh-9rem)] overflow-y-auto pr-2">
            <DocumentNav documents={documents} activeSlug={activeSlug} />
          </div>
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
