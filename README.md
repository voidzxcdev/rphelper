# Законодательство Rockford

Локальная база действующего законодательства сервера **Rockford** (GTA 5 RP): конституция, кодексы, законы и уставы, плюс история изменений и памятка.

В репозитории лежат полные тексты, JSON-база, SQLite и Markdown-копии каждого документа. Веб-приложение умеет открывать документы и искать статьи.

## Что внутри

- `data/legislation.json` — полная база
- `data/rockford-legislation.sqlite` — та же база в SQLite, с полнотекстовым поиском
- `data/documents/` — Markdown каждого документа
- `data/history/` — история изменений документов
- `data/forum-change-registry.md` — реестр изменений с форума Rockford
- `scripts/download_legislation.py` — повторная загрузка публичных текстов

Живые страницы форума Rockford сейчас требуют вход в аккаунт. Пароль в этот проект не сохраняется. Тексты собраны из публичного каталога законов Rockford, у каждого документа есть ссылка на оригинальную тему форума.

## Запуск

```bash
npm install
npm run dev
```

Приложение слушает порт `4317`.

Повторно скачать базу:

```bash
python3 -m pip install beautifulsoup4 lxml
python3 scripts/download_legislation.py
```
