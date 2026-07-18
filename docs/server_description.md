# Описание серверного приложения UniGrid

## Общая информация

**UniGrid Server** (`apps/server`, пакет `@unigrid/server`) — REST API на Hono + TypeScript для управления спортивным/учебным центром. Сервер обеспечивает аутентификацию, авторизацию, CRUD доменных сущностей, генерацию расписания, платежи, отчёты и доставку уведомлений (in-app, Telegram, MAX).

Работает как **два процесса**:
- **HTTP API** (`src/main.ts`) — REST + cron (rolling-window событий, статусы событий)
- **Worker** (`src/worker.ts`) — BullMQ-потребители очередей `telegram` / `max` / `notifications` (нужен `REDIS_URL`)

### Технологический стек

| Слой | Технология |
|------|------------|
| Framework | Hono 4.10.7 + `@hono/node-server` 1.19.6 |
| Язык | TypeScript 5.6.3 |
| БД / ORM | PostgreSQL, Drizzle ORM 0.39.3, Drizzle Kit 0.31.7 |
| Валидация | Zod 3.25.76, `@hono/zod-validator`, drizzle-zod |
| Аутентификация | JWT (`jose` 5.9.6, HS256, 7 дней) |
| Пароли | Argon2 0.41.1 |
| Очереди | BullMQ + ioredis (опционально, по `REDIS_URL`) |
| Cron | `node-cron` (в процессе API) |
| Recurrence | `rrule`, `date-fns-tz` |
| Боты | Telegram HTTP API; MAX через `@maxhub/max-bot-api` |
| Запуск / сборка | `tsx` (dev), `tsup` (build), Vitest (тесты) |
| Shared | `@unigrid/shared` — схема БД, типы, разрешения |

WebSocket / SSE **нет**. In-app уведомления клиент опрашивает поллингом; push — через Telegram/MAX и worker.

Смежные документы: [`scheduler.md`](./scheduler.md), [`notifications_module_run.md`](./notifications_module_run.md), [`ENV_PARAMETERS.md`](./ENV_PARAMETERS.md).

## Структура приложения

```text
apps/server/
  src/
    main.ts                 # HTTP API: DB + createApp() + cron
    worker.ts               # BullMQ worker (telegram / max / notifications)
    app.ts                  # CORS, /health, монтирование маршрутов
    index.ts                # экспорт типа App для Hono RPC клиента
    middleware/             # auth, error
    lib/                    # env, access-control, scope-filtering, scheduler,
                            # event-generator, queues, auto-assignment, API ботов
    modules/                # feature-модули (routes / handlers / dto / index)
    db/                     # pool, migrate, seed, service-seed, check-db
    scripts/run-maintenance.ts
  drizzle/                  # SQL-миграции
  tests/                    # Vitest integration
```

### Точки входа

| Файл | Назначение |
|------|------------|
| `main.ts` | API-сервер, планировщик расписания |
| `worker.ts` | Асинхронная доставка уведомлений |
| `scripts/run-maintenance.ts` | Разовая генерация событий (`maintenance:run`) |
| `index.ts` | Тип `App` для клиента `hc<App>()` |

### Архитектура модулей

Каждый модуль обычно содержит:
- **routes.ts** — маршруты API
- **handlers.ts** — обработчики
- **dto.ts** — Zod-схемы
- **index.ts** — экспорт

### Монтирование маршрутов (`app.ts`)

| Prefix | Модуль |
|--------|--------|
| `/health` | liveness |
| `/api/auth` | auth |
| `/api/participants` | organization-members |
| `/api/public` | public register |
| `/api/roles` | roles |
| `/api/locations` | locations |
| `/api/activities` | activities |
| `/api/cohorts` | cohorts |
| `/api/assignments` | assignments |
| `/api/events` | events |
| `/api/attendance` | attendance |
| `/api/notifications` | outbound campaigns |
| `/api/telegram` | Telegram link + bot |
| `/api/max` | MAX link + bot |
| `/api/profile` | self-service profile |
| `/api/in-app-notifications` | bell notifications |
| `/api/reports` | reports |
| `/api/payments` | payments / SBP |
| `/api/organizations` | org settings |

**Не смонтированы:** `modules/location-staff/` (устаревший код; привязка к локациям — таблица `member_locations` + `ensureLocationAccess`). Пустые заготовки: `modules/groups/`, `modules/group-staff/`.

## API Endpoints

### Health

#### GET `/health`
- Без авторизации
- Ответ: `{ status: "ok", timestamp: ISO string }`

### Аутентификация (`/api/auth`)

#### POST `/api/auth/login`
- **Валидация**: `loginDto` (email, password)
- Проверка пароля (Argon2), выбор первой активной организации, JWT на 7 дней
- Ответ: `AuthResponse` (token, user)

#### GET `/api/auth/me`
- **Защита**: `authMiddleware`
- Профиль, организации с ролями, `effectivePermissions` для активной организации
- Ответ: `UserProfileResponse`

### Участники (`/api/participants`)

Все маршруты (кроме public) — `authMiddleware`.

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/` | Список членов организации |
| GET | `/:id` | Один участник |
| POST | `/` | Создать пользователя / добавить в организацию |
| PUT | `/:id` | Обновить данные, роль, профили, пароль |
| DELETE | `/:id` | Удалить членство (user в БД остаётся) |
| POST | `/:id/deactivate` | Мягкая деактивация |
| POST | `/:id/anonymize` | Анонимизация ПДн |

### Публичная регистрация (`/api/public`)

#### POST `/api/public/register`
- Без JWT — саморегистрация

### Роли (`/api/roles`)

| Метод | Путь | Auth | Назначение |
|-------|------|------|------------|
| GET | `/` | JWT | Системные + кастомные роли организации |
| GET | `/public` | нет | Роли для публичной регистрации |
| GET | `/:id` | JWT | Одна роль |
| PATCH | `/:id` | JWT | Обновление permissions роли |

### Локации (`/api/locations`)

CRUD + архивация; список с scope-filtering.

| Метод | Путь |
|-------|------|
| GET/POST | `/` |
| GET/PUT/DELETE | `/:id` |
| POST | `/:id/archive` |

### Активности / секции (`/api/activities`)

CRUD + архивация; scope-filtering; JOIN на локации. Create/update может запускать генерацию событий (см. `scheduler.md`).

| Метод | Путь |
|-------|------|
| GET/POST | `/` |
| GET/PATCH/DELETE | `/:id` |
| POST | `/:id/archive` |

### Когорты (`/api/cohorts`)

Группы участников (`participant_groups`).

| Метод | Путь | Назначение |
|-------|------|------------|
| GET/POST | `/` | Список / создание |
| GET/PATCH/DELETE | `/:id` | CRUD одной |
| GET | `/:id/members` | Участники когорты |
| GET | `/:id/available-members` | Кандидаты на добавление |
| POST | `/:id/members` | Добавить участников |
| DELETE | `/:id/members/:memberId` | Убрать участника |
| POST | `/:id/archive` | Архивация |

### Назначения (`/api/assignments`)

Привязка участника или когорты к активности (`activity_assignments`). Изменение состава синхронизирует attendance будущих событий.

| Метод | Путь |
|-------|------|
| GET | `/` (фильтры: activityId, participantGroupId, memberId) |
| POST | `/` |
| DELETE | `/:id` |

### События (`/api/events`)

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/` | Список + scope; фильтры `start`, `end`, `activityId`, `participantGroupId`, `groupId`; поле `trainerInfo` |
| GET | `/:id` | Одно событие + тренеры + `locationName` |
| POST | `/` | Создание; опционально `studentIds`; цвет из активности |
| PATCH | `/:id` | Обновление |
| DELETE | `/:id` | Удаление |
| DELETE | `/:id/attendees/:studentId` | Снять участника (с учётом платежей) |

Создание/обновление может ставить в очередь напоминания о занятии.

### Посещаемость (`/api/attendance`)

Статусы: `booked` \| `present` \| `absent` \| `warned` \| `late`.

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/events/:id/attendance` | Ведомость события |
| POST | `/events/:id/attendance` | Массовое сохранение (+ notes) |
| PATCH | `/:id` | Одна запись |
| POST | `/:id/report` | Самоотчёт ученика/родителя |
| GET | `/history` | История + фильтры и пагинация |

Отметка отсутствия может ставить job в очередь уведомлений.

### Уведомления / кампании (`/api/notifications`)

| Метод | Путь | Назначение |
|-------|------|------------|
| POST | `/send` | Ручная рассылка (Telegram/MAX + in-app) |
| GET | `/groups` | Хелперы групп получателей |
| GET | `/history` | История кампаний |
| GET/PATCH | `/settings` | Настройки уведомлений организации |

### In-app уведомления (`/api/in-app-notifications`)

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/` | Список для пользователя |
| GET | `/unread-count` | Счётчик непрочитанных |
| PATCH | `/:id/read` | Прочитать одно |
| PATCH | `/read-all` | Прочитать все |

### Telegram (`/api/telegram`)

| Метод | Путь | Auth | Назначение |
|-------|------|------|------------|
| GET | `/status` | JWT | Статус привязки |
| POST | `/link` | JWT | Токен / deep-link |
| POST | `/bot/link` | bot secret | Завершение привязки |
| POST | `/bot/status` | bot secret | Статус от бота |
| POST | `/bot/preferences` | bot secret | Настройки от бота |
| POST | `/bot/revoke` | bot secret | Отвязка |
| POST | `/bot/attendance-response` | bot secret | Ответ по посещаемости |
| POST | `/webhook/:secret` | URL secret | Webhook Telegram |

Bot secret: заголовок `x-telegram-bot-secret` (`TELEGRAM_BOT_API_SECRET` или `TELEGRAM_WEBHOOK_SECRET`).

### MAX (`/api/max`)

Аналогично Telegram (без webhook URL в текущих routes):

| Метод | Путь | Auth |
|-------|------|------|
| GET | `/status` | JWT |
| POST | `/link` | JWT |
| POST | `/bot/link`, `/bot/status`, `/bot/preferences`, `/bot/revoke`, `/bot/attendance-response` | bot secret (`MAX_BOT_API_SECRET`) |

### Профиль (`/api/profile`)

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/children` | Дети родителя |
| PATCH | `/notification-preferences` | Каналы уведомлений |
| PATCH | `/menu-visibility` | Видимость пунктов меню |
| PATCH | `/` | Свой профиль |
| PATCH | `/password` | Смена пароля |

### Отчёты (`/api/reports`)

Все — JWT:

| Путь | Отчёт |
|------|--------|
| GET `/attendance` | Посещаемость |
| GET `/events` | События |
| GET `/locations` | Локации |
| GET `/trainers` | Тренеры |
| GET `/groups` | Группы/когорты |
| GET `/payments` | Платежи |
| GET `/athletes` | Спортсмены |

### Платежи (`/api/payments`)

| Метод | Путь | Auth | Назначение |
|-------|------|------|------------|
| GET | `/parent/students` | JWT | Ученики, за которых можно платить |
| GET | `/parent/overview` | JWT | Обзор платежей родителя |
| GET | `/admin` | JWT | Админ-список |
| GET | `/export` | JWT | CSV-экспорт |
| POST | `/intents` | JWT | Создать intent (SBP mock) |
| POST | `/dev/simulate` | JWT | Dev-симуляция оплаты |
| POST | `/sbp/webhook` | опц. `SBP_WEBHOOK_SECRET` (`x-unigrid-secret`) | Webhook провайдера |

### Организации (`/api/organizations`)

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/` | Текущая организация (+ settings) |
| PATCH | `/` | Обновление настроек (таймзона, уведомления и т.д.) |

## Модули

### Auth (`modules/auth/`)
`loginHandler`, `meHandler`; DTO login / response-типы.

### Organization Members (`modules/organization-members/`)
CRUD участников, deactivate/anonymize; отдельно `publicRoutes` → `/api/public/register`.

### Roles (`modules/roles/`)
Список, public-список, get/patch по id.

### Locations / Activities / Cohorts / Assignments / Events / Attendance
Доменная структура центра, расписание и посещаемость; scope-filtering и проверки `canAccess*`.

### Notifications (`modules/notifications/`)
Ручные кампании и org settings; перепланирование напоминаний.

### In-app notifications (`modules/in-app-notifications/`)
API колокольчика.

### Telegram / MAX (`modules/telegram/`, `modules/max/`)
Привязка аккаунтов и bot-callback endpoints.

### Profile (`modules/profile/`)
Self-service: дети, prefs, профиль, пароль.

### Reports (`modules/reports/`)
Агрегированные GET-отчёты.

### Payments (`modules/payments/`, `providers/sbp-mock.ts`)
Intents, parent/admin views, webhook, CSV.

### Organizations (`modules/organizations/`)
Чтение/обновление настроек организации.

## Middleware

### Auth (`middleware/auth.ts`)
1. `Authorization: Bearer <JWT>`
2. `jose.jwtVerify` с `JWT_SECRET`
3. Payload: `userId`, `organizationId`
4. `getMemberIdByUserAndOrg` → активное членство; иначе 403
5. В контекст: `user`, `userId`, `organizationId`, `memberId`

Bot-endpoints и SBP webhook JWT не используют — shared secrets.

### Error (`middleware/error.ts`)
`HTTPException`, `ZodError` (400 + детали), прочие → 500; в production детали скрываются.

## Библиотеки и утилиты

### Database (`db/index.ts`)
Singleton pool PostgreSQL (min/max, idle/connection timeouts, `statement_timeout`), `initDatabase` / `getDb` / `getPool` / `closeDatabase` / `checkDatabaseConnection` / `getPoolStats`. Graceful shutdown из `main.ts`.

### Access Control (`lib/access-control.ts`)
- `getMemberIdByUserAndOrg`, `getMemberWithPermissions`
- `canAccessActivity`, `canAccessCohort`, `canAccessLocation`, `canAccessEvent`
- `canAssignStaff`, `getAccessibleGroupIds`, `getAccessibleLocationIds`
- Owner — полный доступ; иначе роль + `customPermissionsOverride` (глубокое слияние); scope `all` / `assigned_only`

### Scope Filtering (`lib/scope-filtering.ts`)
SQL-условия для когорт, активностей, локаций, событий. При `assigned_only` — через `activity_assignments` / `member_locations`; для родителей — события через детей (`userRelationships`).

### Environment (`lib/env.ts`)
Zod-валидация при старте. См. также [`ENV_PARAMETERS.md`](./ENV_PARAMETERS.md).

| Переменная | Обязательность | Назначение |
|------------|----------------|------------|
| `DATABASE_URL` | да | PostgreSQL |
| `JWT_SECRET` | да (≥32) | JWT |
| `PORT` | default 3000 | HTTP |
| `NODE_ENV` | default development | |
| `CORS_ORIGIN` | **обязателен в production** | CORS |
| `APP_TIMEZONE` | опц. | Форматирование дат |
| `SCHEDULER_TIMEZONE` | опц. | TZ cron (иначе UTC) |
| `REDIS_URL` | для worker/очередей | Redis |
| `TELEGRAM_*` | опц. | Бот Telegram |
| `MAX_*` | опц. | Бот MAX (`MAX_BOT_LINK_TEMPLATE` должен содержать `{token}`) |
| `SBP_WEBHOOK_SECRET` | опц. | Защита webhook платежей |

Порядок загрузки `.env` в dev: system → `apps/server/.env` → корневой `.env`.

### Types (`lib/types.ts`)
`AppEnv`, `AppContext`, `AuthUser`.

### Auto Assignment (`lib/auto-assignment.ts`)
`ensureLocationAccess(memberId, locationId)` — при необходимости создаёт запись в `member_locations`.

### Event Generator (`lib/event-generator.ts`)
- `generateEventsForActivity` / `generateEventsForAllActivities` — RRULE → события на горизонт (~30 дней)
- `syncAttendanceForActivityEvents` — синхронизация посещаемости/состава
- Учёт `activeRange`, цвет из activity, назначения member/cohort → attendance
- Принцип: в основном **создание** слотов; детали — в [`scheduler.md`](./scheduler.md)

### Scheduler (`lib/scheduler.ts`)
| Cron | Задача |
|------|--------|
| `0 2 * * *` | Rolling window: генерация событий |
| `0 * * * *` | `scheduled` → `completed` для прошедших |

`runScheduleMaintenanceNow` — для CLI `maintenance:run`.

### Queues (`lib/queues.ts`) + Worker (`worker.ts`)
Очереди: `telegram`, `max`, `notifications`. Типы notification jobs включают class reminders, absence, payment_received и др. (см. `notifications_module_run.md`).

### Telegram / MAX API helpers
`lib/telegram-api.ts`, `lib/max-api.ts`, `lib/datetime.ts`.

## Планировщик и фоновые задачи

```text
API process (main.ts)
  ├── HTTP REST
  ├── cron 02:00  → generateEventsForAllActivities
  └── cron hourly → mark past events completed

Worker process (worker.ts)  [REDIS_URL]
  ├── queue telegram  → send + update deliveries
  ├── queue max       → send + update deliveries
  └── queue notifications → fan-out (reminders, absences, payments, …)
```

Триггеры генерации/sync также из handlers активностей и assignments.

## База данных

### Миграции
- Конфиг: `drizzle.config.ts`
- SQL: `apps/server/drizzle/`
- Скрипты: `db:generate`, `db:migrate` / `db:migrate:dev`, `db:push`, `db:studio`

### Схема (`packages/shared/schema.ts`)

Основные таблицы:
- **users**, **user_relationships**, **organizations**, **organization_members**, **roles**
- **participant_groups**, **participant_group_members**
- **locations**, **member_locations**
- **activities**, **activity_assignments**, **events**
- **attendance** (enum: booked, present, absent, warned, late; unique eventId+studentId)
- **payments**, **transactions**, **student_subscriptions**, **salary_settings**
- **in_app_notifications**, **notification_campaigns**, **notification_deliveries**
- **telegram_links** / **telegram_link_tokens**, **max_links** / **max_link_tokens**

### Seed
- `db:seed` / `db:seed:dev` — тестовые данные
- `db:seed:service` / `db:seed:service:dev` — сервисный seed

### Check DB (`db/check-db.ts`)
Утилита проверки состояния БД.

## Конфигурация

### CORS
- Development: `http://localhost:5173`, `http://127.0.0.1:5173`
- Production: единственный origin из `CORS_ORIGIN` (обязателен)
- Credentials: включены

### Логирование
`hono/logger` только в development; auth middleware также пишет подробные логи в dev.

### Обработка ошибок
`app.onError(errorHandler)` — последним в цепочке.

## Безопасность

- JWT HS256, TTL 7 дней, payload: `userId` + `organizationId`
- Пароли — Argon2
- Входные данные — Zod (`@hono/zod-validator`)
- Защищённые маршруты — `authMiddleware` + `canAccess*` / scope
- Интеграции ботов и SBP — shared secrets, не JWT пользователя

## Особенности реализации

### Мультитенантность
`organizationId` из JWT; запросы фильтруются по организации.

### Разрешения
Роли + `customPermissionsOverride`; Owner — полный доступ; эффективные права считаются в runtime (`/api/auth/me`).

### Scope-based доступ
`all` vs `assigned_only` через `activity_assignments` и `member_locations` (не через устаревшие group_staff/location_staff модули).

### Пул соединений
Оптимизированный pool, graceful shutdown, таймауты.

### JSONB-поля
- `profileData` / `internalProfileData` — merge при update
- `eventStaff` — `memberId`, `role` (`head_coach` \| `assistant` \| `substitute`), `customRate?`, `isAutoAssigned?`
- `materials` — метаданные секций/событий (color, описание, цены и т.д.)
- `scheduleConfig` — RRULE, `startTime` / `durationMinutes` / `daySlots`, `activeRange`; legacy-форматы поддерживаются

### Резолвинг тренеров
Для событий: из `eventStaff` и из `activity_assignments` → поле `trainerInfo`.

### Real-time
Нет WebSocket. In-app — polling; внешние каналы — Telegram/MAX через worker.

## Зависимости от `@unigrid/shared`

Схемы Drizzle, TypeScript-типы, Zod-схемы, типы `RolePermissions`.

## Скрипты (`apps/server/package.json`)

| Скрипт | Назначение |
|--------|------------|
| `dev` | API с hot reload |
| `dev:worker` | Worker с hot reload |
| `build` | tsup → `dist/` |
| `start` / `start:worker` | Production API / worker |
| `db:generate` / `db:migrate*` / `db:push` / `db:studio` | Миграции |
| `db:seed*` / `db:seed:service*` | Seeds |
| `maintenance:run` | Разовая генерация расписания |
| `test*` / `test:db:*` | Vitest + тестовая БД в Docker |

## Известные пробелы / дальнейшая работа

Уже реализовано (не считать «будущим»): платежи, отчёты, уведомления, Telegram/MAX, profile, organizations, worker/Redis.

Остаётся / заготовки:
- Полноценные documents / homework (если появятся в продукте)
- Rate limiting, кеширование часто читаемых данных
- WebSocket / SSE (сейчас polling)
- Дочистка неиспользуемого `location-staff` модуля
- Расширение провайдеров платежей за пределы SBP mock
