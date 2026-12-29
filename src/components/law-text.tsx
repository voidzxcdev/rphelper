import { articleAnchor } from "@/lib/legislation-meta";

const HEADING =
  /^(?:Глава|ГЛАВА|Раздел|РАЗДЕЛ|Часть|ЧАСТЬ|Особенная часть|Общая часть|Приложение)\b/i;
const ARTICLE = /^(?:Статья\s*\d+(?:\.\d+)*\.?|\d+\.\d+(?:\.\d+)*\.?)$/i;

export function LawText({ body }: { body: string }) {
  const lines = body.split("\n");

  return (
    <article className="law-text space-y-3">
      {lines.map((line, index) => {
        const text = line.trim();
        if (!text) return null;
        if (HEADING.test(text)) {
          return (
            <h2
              key={index}
              className="pt-5 font-heading text-xl text-amber-100 first:pt-0"
            >
              {text}
            </h2>
          );
        }
        if (ARTICLE.test(text)) {
          const number = text.replace(/^Статья\s*/i, "").replace(/\.$/, "");
          const id = articleAnchor(number, index);
          return (
            <h3
              key={index}
              id={id}
              className="scroll-mt-36 pt-2 font-heading text-base text-amber-50"
            >
              {text.startsWith("Статья") || text.startsWith("статья")
                ? text
                : `Статья ${text}`}
            </h3>
          );
        }
        return (
          <p key={index} className="text-[15px] leading-7 text-stone-200">
            {text}
          </p>
        );
      })}
    </article>
  );
}
