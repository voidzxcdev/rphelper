# Rockford overlay

Компактное окно для сотрудника Rockford. Оно записывает микрофон и, если система отдаёт loopback, звук игры, расшифровывает запись и предлагает статьи из базы законодательства.

При первом запуске программа сама скачивает:

- Whisper `ggml-small.bin`
- Qwen3.5 4B `Q4_K_M`

Модели лежат в `%LOCALAPPDATA%\RockfordOverlay\models` на Windows и в `~/.local/share/rockford-overlay/models` на Linux. Qwen работает на процессоре, без видеокарты.

## Готовый файл

Скачайте [RPHelper.exe](https://github.com/voidzxcdev/rphelper/releases/download/v0.1.0/RPHelper.exe) и запустите его на Windows 10 или Windows 11. Rust ставить не нужно. База законов уже внутри. При первом запуске программа скачивает модели и рядом с собой создаёт `rockford-transcribe.exe`.

Если Windows пишет, что не найден `VCRUNTIME140.dll`, поставьте [Microsoft Visual C++ Redistributable](https://aka.ms/vs/17/release/vc_redist.x64.exe).

## Сборка из исходников

Нужны Rust, CMake и C++ компилятор.

```bash
cd overlay
cargo build --release --workspace
```

Запускайте оба файла из одной папки:

- `rockford-overlay`
- `rockford-transcribe`

Рядом должна быть база `data/legislation.json` из корня репозитория. Её путь можно задать переменной `ROCKFORD_LAWS`.

## Как пользоваться

1. Дождитесь окончания автоматической настройки.
2. Нажмите «Начать запись».
3. Остановите запись. Появятся расшифровка, статьи и связанные нормы.
4. Если звук не разобрался, поправьте текст и нажмите «Разобрать».

Кнопка «Пример» подставляет учебную запись. Решение о статьях принимает сотрудник.
