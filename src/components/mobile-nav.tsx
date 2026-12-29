"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { DocumentNav } from "@/components/document-nav";
import type { DocumentIndexItem } from "@/lib/legislation-meta";

export function MobileNav({
  documents,
  activeSlug,
}: {
  documents: DocumentIndexItem[];
  activeSlug?: string;
}) {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="border-white/10 bg-white/5 text-stone-100 lg:hidden"
            aria-label="Открыть список документов"
          />
        }
      >
        <Menu />
      </SheetTrigger>
      <SheetContent side="left" className="w-[86vw] border-white/10 bg-[#16140f] text-stone-100">
        <SheetHeader>
          <SheetTitle className="text-stone-100">Документы Rockford</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-2 px-4 pb-3 text-sm">
          <Link href="/arrest" className="text-amber-100">
            Задержание
          </Link>
          <Link href="/overlay" className="text-amber-100">
            Оверлей
          </Link>
          <Link href="/handbook" className="text-stone-300">
            Памятка
          </Link>
        </div>
        <div className="overflow-y-auto px-3 pb-6">
          <DocumentNav documents={documents} activeSlug={activeSlug} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
