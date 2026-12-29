import Link from "next/link";
import { CATEGORY_LABELS, type DocumentIndexItem } from "@/lib/legislation-meta";

const ORDER: DocumentIndexItem["category"][] = [
  "constitution",
  "code",
  "law",
  "charter",
  "other",
];

export function DocumentNav({
  documents,
  activeSlug,
}: {
  documents: DocumentIndexItem[];
  activeSlug?: string;
}) {
  return (
    <nav className="space-y-5">
      {ORDER.map((category) => {
        const items = documents.filter((doc) => doc.category === category);
        if (!items.length) return null;
        return (
          <div key={category}>
            <p className="mb-2 px-2 text-[11px] font-semibold tracking-[0.16em] text-amber-200/70 uppercase">
              {CATEGORY_LABELS[category]}
            </p>
            <ul className="space-y-0.5">
              {items.map((doc) => {
                const active = doc.slug === activeSlug;
                return (
                  <li key={doc.id}>
                    <Link
                      href={`/docs/${doc.slug}`}
                      className={`block rounded-lg px-2 py-1.5 text-sm leading-5 transition-colors ${
                        active
                          ? "bg-amber-200/15 text-amber-50"
                          : "text-stone-300 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      {doc.title}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
