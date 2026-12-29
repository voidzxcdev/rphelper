#!/usr/bin/env python3
"""Download the current Rockford legislation corpus and write a local database."""

from __future__ import annotations

import json
import re
import sqlite3
import time
import urllib.request
from datetime import datetime, timezone
from html import unescape
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
RAW = DATA / "raw"
DOCS_DIR = DATA / "documents"
HISTORY_DIR = DATA / "history"

CATALOG_URL = "https://docossum.com/legal/rockford"
HISTORY_URL = "https://docossum.com/legal/rockford/history"
HANDBOOK_URL = "https://docossum.com/handbook/rockford"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

CATEGORY_RULES = [
    ("constitution", ("конституц",)),
    ("code", ("кодекс",)),
    ("charter", ("устав",)),
    ("law", ("закон",)),
]

ARTICLE_SPLIT = re.compile(
    r"(?=(?:^|\n)\s*(?:Статья\s*\n?\s*\d+(?:\.\d+)*\.?|\d+\.\d+(?:\.\d+)*\.?(?:\s|$)))",
    re.MULTILINE,
)
HEADING_RE = re.compile(
    r"^(?:Глава|ГЛАВА|Раздел|РАЗДЕЛ|Часть|ЧАСТЬ|Особенная часть|Общая часть|Приложение)\b.*$",
    re.IGNORECASE | re.MULTILINE,
)
ARTICLE_LINE_RE = re.compile(
    r"^(?:Статья\s*\d+(?:\.\d+)*\.?|\d+\.\d+(?:\.\d+)*\.?)$|^(?:Статья\s+)?\d+\.\d+",
    re.IGNORECASE,
)


def fetch(url: str, retries: int = 6) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ru"})
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            wait = min(2 ** attempt, 20)
            print(f"  retry {attempt}/{retries} for {url}: {exc}", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"Failed to fetch {url}: {last_error}")


def html_to_text(html: str) -> str:
    soup = BeautifulSoup(html, "lxml")
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()
    text = soup.get_text("\n")
    text = unescape(text)
    text = text.replace("\xa0", " ").replace("\u200b", "")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def slugify(title: str) -> str:
    table = str.maketrans(
        {
            "а": "a",
            "б": "b",
            "в": "v",
            "г": "g",
            "д": "d",
            "е": "e",
            "ё": "e",
            "ж": "zh",
            "з": "z",
            "и": "i",
            "й": "i",
            "к": "k",
            "л": "l",
            "м": "m",
            "н": "n",
            "о": "o",
            "п": "p",
            "р": "r",
            "с": "s",
            "т": "t",
            "у": "u",
            "ф": "f",
            "х": "h",
            "ц": "ts",
            "ч": "ch",
            "ш": "sh",
            "щ": "sch",
            "ъ": "",
            "ы": "y",
            "ь": "",
            "э": "e",
            "ю": "yu",
            "я": "ya",
        }
    )
    value = title.lower().translate(table)
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value or "document"


def categorize(title: str) -> str:
    lowered = title.lower()
    for name, needles in CATEGORY_RULES:
        if any(needle in lowered for needle in needles):
            return name
    return "other"


def extract_catalog(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "lxml")
    docs = []
    seen = set()
    for anchor in soup.select('a[href*="/legal/rockford/document/"]'):
        href = anchor.get("href") or ""
        match = re.search(r"/document/(\d+)", href)
        title = " ".join(anchor.get_text(" ", strip=True).split())
        if not match or not title or match.group(1) in seen:
            continue
        seen.add(match.group(1))
        docs.append(
            {
                "id": match.group(1),
                "title": title,
                "catalog_url": f"https://docossum.com/legal/rockford/document/{match.group(1)}",
            }
        )
    return docs


def extract_original_url(html: str) -> str | None:
    soup = BeautifulSoup(html, "lxml")
    for anchor in soup.find_all("a", href=True):
        label = " ".join(anchor.get_text(" ", strip=True).split())
        href = anchor["href"]
        if "Открыть оригинал" in label and "forum.gta5rp.com" in href:
            return href
    match = re.search(r'href="(https://forum\.gta5rp\.com/threads/[^"]+)"[^>]*>\s*Открыть оригинал', html)
    return match.group(1) if match else None


def extract_updated(text: str) -> str | None:
    match = re.search(r"Последнее обновление\s+([^\n]+)", text)
    if match:
        return match.group(1).strip()
    match = re.search(r"Редакция от\s+([0-9.\-]+)", text)
    return match.group(1).strip() if match else None


def extract_body(text: str, title: str) -> str:
    marker = "Создать законопроект"
    start = text.find(marker)
    body = text[start + len(marker) :] if start >= 0 else text
    footer = re.search(r"\nВедомства\s*\nЗаконы\s*\nАссистент", body)
    if footer:
        body = body[: footer.start()]

    lines = [line.replace("\u200b", "").rstrip() for line in body.splitlines()]
    # Drop a trailing table of contents copied after the document body.
    while lines and not lines[-1].strip():
        lines.pop()
    trailing = 0
    for line in reversed(lines):
        stripped = line.strip()
        if not stripped:
            trailing += 1
            continue
        if HEADING_RE.match(stripped):
            trailing += 1
            continue
        break
    if trailing >= 3:
        lines = lines[: len(lines) - trailing]

    toc_idx = next(
        (
            i
            for i, line in enumerate(lines)
            if line.strip().lower() in {"оглавление", "содержание"}
        ),
        None,
    )
    article_idx = next(
        (
            i
            for i, line in enumerate(lines)
            if ARTICLE_LINE_RE.match(line.strip()) or line.strip().startswith("Статья")
        ),
        None,
    )
    start_idx = 0
    if toc_idx is not None:
        first_heading = next(
            (
                lines[i].strip()
                for i in range(toc_idx + 1, len(lines))
                if HEADING_RE.match(lines[i].strip())
            ),
            None,
        )
        repeat_idx = None
        if first_heading:
            seen = False
            for i in range(toc_idx + 1, len(lines)):
                if lines[i].strip() == first_heading:
                    if seen:
                        repeat_idx = i
                        break
                    seen = True
        start_idx = repeat_idx if repeat_idx is not None else toc_idx + 1
    elif article_idx is not None:
        heading_idxs = [
            i for i in range(article_idx) if HEADING_RE.match(lines[i].strip())
        ]
        start_idx = heading_idxs[-1] if heading_idxs else article_idx
    lines = lines[start_idx:]

    body = "\n".join(lines).strip()
    body = re.sub(r"\n{3,}", "\n\n", body)
    if title and not body.startswith(title):
        body = f"{title}\n\n{body}"
    return body.strip()


def parse_articles(body: str) -> list[dict]:
    chunks = [chunk.strip() for chunk in ARTICLE_SPLIT.split(body) if chunk.strip()]
    articles = []
    current_heading = None
    for chunk in chunks:
        heading_match = HEADING_RE.search(chunk)
        if heading_match and not re.match(r"^(?:Статья\s+\d|\d+\.\d+)", chunk):
            current_heading = heading_match.group(0).strip()
        number = None
        numbered = re.match(r"^(?:Статья\s*\n?\s*)?(\d+(?:\.\d+)*)", chunk)
        if numbered and (
            chunk.startswith("Статья") or re.match(r"^\d+\.\d+", chunk)
        ):
            number = numbered.group(1)
        articles.append(
            {
                "number": number,
                "heading": current_heading,
                "text": chunk,
            }
        )
    if not articles:
        articles.append({"number": None, "heading": None, "text": body})
    return articles


def write_sqlite(documents: list[dict], history: list[dict], extras: dict) -> None:
    db_path = DATA / "rockford-legislation.sqlite"
    if db_path.exists():
        db_path.unlink()
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE documents (
            id TEXT PRIMARY KEY,
            slug TEXT NOT NULL,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            catalog_url TEXT,
            forum_url TEXT,
            updated TEXT,
            body TEXT NOT NULL,
            article_count INTEGER NOT NULL
        );
        CREATE TABLE articles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            document_id TEXT NOT NULL,
            number TEXT,
            heading TEXT,
            text TEXT NOT NULL,
            FOREIGN KEY(document_id) REFERENCES documents(id)
        );
        CREATE TABLE history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            document_id TEXT,
            title TEXT,
            body TEXT NOT NULL
        );
        CREATE TABLE extras (
            key TEXT PRIMARY KEY,
            body TEXT NOT NULL
        );
        CREATE VIRTUAL TABLE articles_fts USING fts5(
            document_id, title, number, heading, text
        );
        """
    )
    for doc in documents:
        cur.execute(
            """
            INSERT INTO documents
            (id, slug, title, category, catalog_url, forum_url, updated, body, article_count)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc["id"],
                doc["slug"],
                doc["title"],
                doc["category"],
                doc["catalog_url"],
                doc.get("forum_url"),
                doc.get("updated"),
                doc["body"],
                len(doc["articles"]),
            ),
        )
        for article in doc["articles"]:
            cur.execute(
                "INSERT INTO articles (document_id, number, heading, text) VALUES (?, ?, ?, ?)",
                (doc["id"], article.get("number"), article.get("heading"), article["text"]),
            )
            cur.execute(
                "INSERT INTO articles_fts (document_id, title, number, heading, text) VALUES (?, ?, ?, ?, ?)",
                (
                    doc["id"],
                    doc["title"],
                    article.get("number") or "",
                    article.get("heading") or "",
                    article["text"],
                ),
            )
    for item in history:
        cur.execute(
            "INSERT INTO history (document_id, title, body) VALUES (?, ?, ?)",
            (item.get("document_id"), item.get("title"), item["body"]),
        )
    for key, body in extras.items():
        cur.execute("INSERT INTO extras (key, body) VALUES (?, ?)", (key, body))
    conn.commit()
    conn.close()


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    HISTORY_DIR.mkdir(parents=True, exist_ok=True)

    collected_at = datetime.now(timezone.utc).isoformat()
    catalog_path = RAW / "catalog.html"
    if catalog_path.exists() and catalog_path.stat().st_size > 1000:
        catalog_html = catalog_path.read_text(encoding="utf-8")
    else:
        catalog_html = fetch(CATALOG_URL)
        catalog_path.write_text(catalog_html, encoding="utf-8")
    catalog = extract_catalog(catalog_html)
    if len(catalog) < 30:
        raise SystemExit(f"Catalog looks incomplete: {len(catalog)} documents")

    documents = []
    history = []
    for index, item in enumerate(catalog, start=1):
        print(f"[{index}/{len(catalog)}] {item['title']}", flush=True)
        raw_path = RAW / f"{item['id']}.html"
        if raw_path.exists() and raw_path.stat().st_size > 5000:
            html = raw_path.read_text(encoding="utf-8")
        else:
            html = fetch(item["catalog_url"])
            raw_path.write_text(html, encoding="utf-8")
            time.sleep(0.35)
        text = html_to_text(html)
        body = extract_body(text, item["title"])
        articles = parse_articles(body)
        forum_url = extract_original_url(html)
        slug = slugify(item["title"])
        doc = {
            **item,
            "slug": slug,
            "category": categorize(item["title"]),
            "forum_url": forum_url,
            "updated": extract_updated(text),
            "body": body,
            "articles": articles,
            "char_count": len(body),
        }
        documents.append(doc)
        (DOCS_DIR / f"{item['id']}-{slug}.md").write_text(
            "\n".join(
                [
                    f"# {item['title']}",
                    "",
                    f"- Сервер: Rockford",
                    f"- Каталог: {item['catalog_url']}",
                    f"- Форум: {forum_url or 'нет ссылки'}",
                    "",
                    body,
                    "",
                ]
            ),
            encoding="utf-8",
        )
        time.sleep(0.25)

        history_url = f"{item['catalog_url']}/history"
        try:
            history_raw = RAW / f"{item['id']}-history.html"
            if history_raw.exists() and history_raw.stat().st_size > 2000:
                history_html = history_raw.read_text(encoding="utf-8")
            else:
                history_html = fetch(history_url)
                history_raw.write_text(history_html, encoding="utf-8")
                time.sleep(0.3)
            history_text = html_to_text(history_html)
            history.append(
                {
                    "document_id": item["id"],
                    "title": item["title"],
                    "url": history_url,
                    "body": history_text,
                }
            )
            (HISTORY_DIR / f"{item['id']}-{slug}.md").write_text(history_text, encoding="utf-8")
        except Exception as exc:  # noqa: BLE001
            print(f"  history failed: {exc}", flush=True)
        time.sleep(0.2)

    history_path = RAW / "history.html"
    if history_path.exists() and history_path.stat().st_size > 500:
        global_history_html = history_path.read_text(encoding="utf-8")
    else:
        global_history_html = fetch(HISTORY_URL)
        history_path.write_text(global_history_html, encoding="utf-8")
    global_history = html_to_text(global_history_html)
    (DATA / "history.md").write_text(global_history, encoding="utf-8")

    handbook_path = RAW / "handbook.html"
    if handbook_path.exists() and handbook_path.stat().st_size > 500:
        handbook_html = handbook_path.read_text(encoding="utf-8")
    else:
        handbook_html = fetch(HANDBOOK_URL)
        handbook_path.write_text(handbook_html, encoding="utf-8")
    handbook = html_to_text(handbook_html)
    (DATA / "handbook.md").write_text(handbook, encoding="utf-8")

    extras = {
        "global_history": global_history,
        "handbook": handbook,
    }
    registry_path = DATA / "forum-change-registry.md"
    if registry_path.exists():
        extras["forum_change_registry"] = registry_path.read_text(encoding="utf-8")

    payload = {
        "server": "Rockford",
        "forum": "https://forum.gta5rp.com/forums/server-rockford.883/",
        "collected_at": collected_at,
        "document_count": len(documents),
        "article_count": sum(len(doc["articles"]) for doc in documents),
        "documents": documents,
        "history": history,
        "extras": extras,
        "notes": [
            "Живые страницы форума Rockford сейчас требуют вход в аккаунт.",
            "Полные действующие тексты собраны из публичного каталога законов Rockford, который хранит ссылки на оригинальные темы форума.",
        ],
    }
    (DATA / "legislation.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    index = [
        {
            "id": doc["id"],
            "slug": doc["slug"],
            "title": doc["title"],
            "category": doc["category"],
            "forum_url": doc.get("forum_url"),
            "catalog_url": doc["catalog_url"],
            "updated": doc.get("updated"),
            "article_count": len(doc["articles"]),
            "char_count": doc["char_count"],
        }
        for doc in documents
    ]
    (DATA / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    write_sqlite(documents, history, extras)
    print(
        f"Saved {len(documents)} documents, {payload['article_count']} article blocks",
        flush=True,
    )


if __name__ == "__main__":
    main()
