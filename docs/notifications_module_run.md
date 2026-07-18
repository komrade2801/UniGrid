# Запуск модуля уведомлений (Telegram + MAX + in-app + BullMQ worker)

Документ описывает, как **локально запустить и проверить** весь модуль уведомлений в UniGrid:
- PostgreSQL + Redis (Docker)
- backend `apps/server` (API)
- worker `apps/server` (BullMQ обработчик очередей)
- frontend `apps/client`
- Telegram bot на Python (`apps/telegram-bot`)
- MAX bot на TypeScript (`apps/max-bot`)
- миграции Drizzle (включая новые `.sql`)

## Что входит в модуль

- **Ручные уведомления** (админ/владелец/тренер): отправка на Telegram (если привязан) + сохранение в **in-app уведомления** (колокольчик на сайте).
- **Авто-уведомления**: создаются backend-ом при событиях (занятия/посещаемость/оплата/документы) и исполняются worker-ом через Redis/BullMQ.
- **In-app уведомления**: хранятся в БД, фронт опрашивает их **раз в минуту** (без попапов).

## Важные файлы/каталоги

- **SQL миграции**: `apps/server/drizzle/*.sql`
  - `0002_notifications_telegram.sql`
  - `0003_in_app_notifications.sql`
  - `0004_notifications_max.sql`
- **Журнал миграций Drizzle**: `apps/server/drizzle/meta/_journal.json`
- **Очереди BullMQ**: `apps/server/src/lib/queues.ts`
- **Worker**: `apps/server/src/worker.ts`
- **Telegram bot**: `apps/telegram-bot/bot/*`

## Предварительные требования

- Node.js + npm
- Python 3.10+ (рекомендуется)
- Docker Desktop (с включённым WSL2)

## 1) Настройка переменных окружения

Создайте `.env` в корне репозитория (или убедитесь, что он уже есть).

Минимальный набор для уведомлений:

```env
# --- DB (Docker compose использует эти переменные для контейнера db)
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=unigrid

# Host-порт БД (по умолчанию в docker-compose: 5433)
DB_PORT=5433

# --- Backend
PORT=3000
NODE_ENV=development
JWT_SECRET=ваш_секрет_минимум_32_символа
CORS_ORIGIN=http://localhost:5173

# URL подключения к БД ИЗ ЛОКАЛЬНОГО NODE (не из контейнера!)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/unigrid

# --- Redis / BullMQ (локальный URL; redis из docker-compose по умолчанию на 6379)
REDIS_URL=redis://localhost:6379

# --- Telegram (для отправки сообщений worker-ом)
TELEGRAM_BOT_TOKEN=123456:ABCDEF...
TELEGRAM_BOT_USERNAME=your_bot_name_without_at

# Секрет для bot-endpoints (Python bot -> backend)
TELEGRAM_BOT_API_SECRET=change_me

# --- MAX (для отправки сообщений worker-ом + для TS-бота)
MAX_BOT_TOKEN=your-max-bot-token

# Секрет для bot-endpoints (TS bot -> backend)
MAX_BOT_API_SECRET=change_me_too

# Deep-link шаблон для привязки (должен содержать {token})
MAX_BOT_LINK_TEMPLATE=https://max.ru/@YourBot?start={token}
```

## 2) Запуск Postgres + Redis в Docker

Из корня репозитория:

```bash
docker compose up -d db redis
```

Проверка:

```bash
docker ps
```

Должны быть контейнеры `unigrid_db` и `unigrid_redis`.

## 3) Установка зависимостей (Node)

Из корня репозитория:

```bash
npm install
```

## 4) Применение миграций (Drizzle)

Запуск миграций (development-режим):

```bash
npm run db:migrate:dev
```

Если всё ок — в БД появятся таблицы:
- `telegram_link_tokens`, `telegram_links`
- `max_link_tokens`, `max_links`
- `notification_campaigns`, `notification_deliveries`
- `in_app_notifications`

### Если вы добавили новую `.sql` миграцию вручную

Рекомендуемый способ — **не руками**, а через:

```bash
npm run db:generate
```

Но если миграция добавлена вручную в `apps/server/drizzle/`, Drizzle применит её только если она учтена в:
- `apps/server/drizzle/meta/_journal.json`

Иначе мигратор может “не увидеть” файл.

## 5) Запуск backend (server) и worker

Откройте 2 терминала в корне репозитория.

### Терминал A — backend API

```bash
npm run dev:server
```

### Терминал B — worker (очереди)

```bash
npm run dev:worker --workspace=apps/server
```

Worker обязателен для:
- отправки Telegram (очередь `telegram`)
- авто-уведомлений (очередь `notifications`)

## 6) Запуск frontend (client)

Отдельный терминал:

```bash
npm run dev
```

Обычно: `http://localhost:5173`

## 7) Запуск Telegram bot (Python / aiogram)

### Установка и запуск (Linux / macOS)

```bash
cd apps/telegram-bot
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

Дальше задайте переменные окружения (в рамках текущей консоли) и запустите:

```bash
export BOT_TOKEN="123456:ABCDEF..."
export BACKEND_URL="http://localhost:3000"
export BOT_API_SECRET="change_me"
python -m bot
```

### Установка и запуск (Windows PowerShell — если нужно)

```powershell
cd apps/telegram-bot
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

```powershell
$env:BOT_TOKEN="123456:ABCDEF..."
$env:BACKEND_URL="http://localhost:3000"
$env:BOT_API_SECRET="change_me"
python -m bot
```

### Запуск в Docker (prod / VPS)

В production у нас бот запускается **как отдельный контейнер** `telegram-bot` из `docker-compose.yml`.

Что важно:
- **Нужен общий токен** `TELEGRAM_BOT_TOKEN` (его используют и worker для отправки сообщений, и bot для long-polling)
- **Нужен секрет** `TELEGRAM_BOT_API_SECRET` (bot ходит в backend `/api/telegram/bot/*`)

Запуск на сервере (после того, как `.env` создан и `docker-compose.yml` лежит рядом):

```bash
docker compose pull
docker compose up -d
docker compose logs -f telegram-bot
```

## 7.1) Запуск MAX bot (TypeScript / @maxhub/max-bot-api)

MAX-бот нужен для:
- обработки события `bot_started` (привязка по payload-токену)
- обработки callback-кнопок (например, `att:<attendanceId>:illness`)

### Запуск локально

Из корня репозитория:

```bash
npm run dev --workspace=apps/max-bot
```

Переменные окружения (в `.env` или экспортом в консоль):

```env
BOT_TOKEN=your-max-bot-token
BACKEND_URL=http://localhost:3000
BOT_API_SECRET=change_me_too
```

### Запуск в Docker

В `docker-compose.yml` добавлен сервис `max-bot` (сборка из `apps/max-bot/max-bot.dockerfile`).
Для запуска на сервере убедитесь, что заданы:
- `MAX_BOT_TOKEN`
- `MAX_BOT_API_SECRET`
- `MAX_BOT_LINK_TEMPLATE`

## 8) Быстрый сценарий проверки (ручные уведомления)

1) Убедитесь, что запущены: **db**, **redis**, **server**, **worker**, **client**, **telegram-bot**.
2) На сайте в профиле нажмите **«Привязать Telegram»** и перейдите по deep-link в Telegram.
3) В Telegram нажмите **Start** — бот должен привязать `chatId` к пользователю.
4) На сайте в профиле нажмите **«Привязать MAX»** и перейдите по deep-link в MAX (payload попадёт в событие `bot_started`).
5) В MAX подтвердите запуск бота — бот должен привязать `chatId` к пользователю.
6) На сайте откройте страницу админских уведомлений и отправьте **ручное уведомление**.
7) Ожидаемое поведение:
   - В Telegram и/или MAX придёт сообщение (если канал включён в настройках профиля и привязан).
   - В колокольчике на сайте появится **in-app** уведомление (обновление раз в минуту).

## 9) Типовые проблемы

### Telegram не приходит

- Проверьте, что **worker** запущен (без него очередь не исполняется).
- Проверьте, что `REDIS_URL` и `TELEGRAM_BOT_TOKEN` заданы в окружении **worker**.
- Проверьте, что у пользователя есть `telegram_links.chatId` (привязка прошла).

### Worker не видит Redis

- Проверьте, что `REDIS_URL=redis://localhost:6379` (для локального запуска).
- Проверьте, что контейнер Redis запущен: `docker ps` (должен быть `unigrid_redis`).

### In-app уведомления не появляются

- Проверьте, что применена миграция `0003_in_app_notifications.sql`.
- Проверьте, что фронт раз в минуту опрашивает API `/api/in-app-notifications`.

### Миграция падает на “type already exists”

Обычно это значит, что миграции применялись частично/вручную. Самый простой путь в dev:
- поднять чистую БД (удалить volume `pg_data`) и прогнать `npm run db:migrate:dev` заново.
