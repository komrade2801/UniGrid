# UniGrid

Веб-платформа для управления спортивным или учебным центром: расписание, участники, посещаемость, уведомления и роли (владелец, администратор, тренер, родитель, ученик).

> **Live demo:** _скоро_
> `https://demo.example.com`

---

## Скриншоты

<!-- Раскомментируйте после добавления файлов:

![Дашборд](docs/screenshots/01-dashboard.png)
![Расписание](docs/screenshots/02-schedule.png)
![Участники](docs/screenshots/03-participants.png)
![Посещаемость](docs/screenshots/04-attendance.png)

-->

## Стек

| Слой | Технологии |
|------|------------|
| Monorepo | npm workspaces (`apps/*`, `packages/*`) |
| Client | React, TypeScript, Vite, TanStack Query, Tailwind CSS, Radix UI, Wouter |
| Server | Hono, Zod, JWT, Drizzle ORM |
| Data | PostgreSQL, Redis (очереди / фоновые задачи) |
| Bots | Telegram, MAX (опционально) |
| Deploy | Docker Compose, GitHub Actions → GHCR |

---

## Быстрый старт

Нужны **Node.js ≥ 18**, **npm 9+**, **Docker**.

```bash
git clone <URL_РЕПОЗИТОРИЯ>
cd UniGrid
npm install
cp .env.example .env
```

Отредактируйте `.env` (минимум `JWT_SECRET` ≥ 32 символов). Затем:

```bash
# PostgreSQL (+ Redis при необходимости)
npm run docker:db
docker compose up redis -d

# Миграции и (опционально) локальный сид
npm run db:migrate:dev
# npm run db:seed:dev

# Backend и frontend в разных терминалах
npm run dev:server   # http://localhost:3000
npm run dev          # http://localhost:5173
```

Подробнее: [docs/local-setup.md](docs/local-setup.md), переменные окружения — [.env.example](.env.example).

### Docker (полный стек)

```bash
cp .env.example .env
# задайте IMAGE_REGISTRY=ghcr.io/<ваш-org> и секреты
docker compose up -d
```

Клиент (через nginx): порт **4000**. API с хоста не публикуется — только через `/api` у клиента.

---

## Структура репозитория

```text
apps/
  client/          # React UI
  server/          # Hono API + worker
  telegram-bot/    # Telegram-бот
  max-bot/         # MAX-бот
packages/
  shared/          # Общие схемы и типы (Drizzle)
docs/              # Документация
  screenshots/     # Скриншоты для README / GitHub
```

---

## Документация

- [Локальный запуск](docs/local-setup.md)
- [Описание сервера](docs/server_description.md)
- [Страницы клиента](docs/pages_description.md)
- [Схема БД](docs/dbml.md)
- [Тесты](docs/TEST_SETUP.md)

---

## Лицензия

[MIT](LICENSE)
