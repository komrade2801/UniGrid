# Расписание и генерация событий

Документ описывает **текущую** реализацию rolling-window расписания в UniGrid (не план «to-do»).

**Ключевые файлы:**
- `apps/server/src/lib/event-generator.ts` — генерация событий + sync attendance/staff
- `apps/server/src/lib/scheduler.ts` — cron-задачи
- `apps/server/src/modules/activities/handlers.ts` — create/update activity → генерация
- `apps/server/src/modules/assignments/handlers.ts` — изменение состава → `syncAttendanceForActivityEvents`
- `apps/client/src/components/schedule-builder.tsx` — UI конфигурации `scheduleConfig`
- `packages/shared/schema.ts` — `activities.schedule_config`, `events.status`, `events.event_staff`

---

## Архитектура (как есть)

```text
ScheduleBuilder (UI)
        │  scheduleConfig { rrule, daySlots?, startTime?, durationMinutes?, activeRange? }
        ▼
   Activity (DB)
        │
        ├── create / update activity ──► generateEventsForActivity(horizon = now+30d)
        ├── change assignments ────────► syncAttendanceForActivityEvents
        └── cron 02:00 daily ──────────► generateEventsForAllActivities(now+30d)

events.status: scheduled → (hourly cron) → completed
               scheduled → (ручной update / смена расписания) → canceled
```

Принцип генератора: **только создание**. Существующие события не переписываются «на месте». При смене RRULE будущие слоты без платежей удаляются, с платежами — `canceled`, затем слоты пересоздаются.

Полей `isException` / `cancellationReason` / `canceledBy` в схеме **нет**. Отмена = `events.status = "canceled"`. Любое существующее событие на слот (±1 мин) блокирует повторную генерацию (включая `canceled`).

---

## Формат `scheduleConfig`

JSONB на `activities.schedule_config`. Собирается в `ScheduleBuilder`.

### Общие поля

| Поле | Назначение |
|------|------------|
| `rrule` | Строка RRULE (обязательна для генерации) |
| `activeRange.from` / `activeRange.to` | Окно дат «С» / «По» (ISO date) |
| `dtstart` | Legacy; если нет `activeRange.from` |

### Простой режим (одно время на все дни)

```json
{
  "rrule": "FREQ=WEEKLY;BYDAY=MO,WE,FR",
  "startTime": "19:00",
  "durationMinutes": 60,
  "activeRange": { "from": "2026-01-01", "to": "2026-06-30" }
}
```

### Гибкий режим (`daySlots`)

Разное время/длительность по дням недели (`dayOfWeek`: 0 = понедельник … 6 = воскресенье):

```json
{
  "rrule": "FREQ=WEEKLY;BYDAY=MO,WE",
  "daySlots": [
    { "dayOfWeek": 0, "startTime": "18:00", "durationMinutes": 60 },
    { "dayOfWeek": 2, "startTime": "19:30", "durationMinutes": 90 }
  ],
  "activeRange": { "from": "2026-01-01" }
}
```

Генератор: если есть `daySlots` — берёт слот дня; иначе — `startTime` + `durationMinutes` (дефолт `10:00` / 60 мин).

---

## Генератор (`generateEventsForActivity`)

1. Загружает activity + `organizations.settings.timezone` (дефолт `UTC`).
2. Без `rrule` → 0 событий.
3. Без `defaultLocationId` → skip (warning в лог).
4. Диапазон: `max(now, activeRange.from|dtstart)` … `min(horizon, activeRange.to)`.
5. Даты: `RRule.between(start, end)`.
6. Время слота в TZ организации → UTC через `date-fns-tz` (`fromZonedTime`).
7. Дедуп: любое событие той же `activityId` с `startTime` в ±1 минуту → слот пропускается.
8. Staff: прямые assignments + members когорт с ролями Owner/Admin/Trainer → `event_staff[]` с `isAutoAssigned: true`, `role: "head_coach"`.
9. Students: прямые Student + Student из когорт → `attendance` со статусом `booked`.

### Массовая генерация

`generateEventsForAllActivities(horizon)` — все неархивные activities с `rrule`.

Ручной запуск: `npm run maintenance:run --workspace=apps/server` → `runScheduleMaintenanceNow()` (горизонт +30 дней).

---

## Cron (`scheduler.ts`)

Стартуют из `apps/server/src/main.ts` при поднятии API.

| Задача | Расписание | TZ | Действие |
|--------|------------|-----|----------|
| Rolling window | `0 2 * * *` (02:00) | `SCHEDULER_TIMEZONE` или `UTC` | Генерация на 30 дней вперёд для всех активностей |
| Status updater | `0 * * * *` (каждый час) | то же | `scheduled` → `completed`, если `endTime < now` (UTC) |

Внутри генерации для каждой организации используется её `settings.timezone`, а не TZ cron.

Env: `SCHEDULER_TIMEZONE`, опционально `APP_TIMEZONE` (форматирование в других местах).

---

## Когда что вызывается

| Событие | Поведение |
|---------|-----------|
| **Create activity** с `rrule` | `generateEventsForActivity(+30d)`; в ответе `eventsGenerated`, опционально `warning` |
| **Update activity** — смена name/location | Будущие `scheduled` события: title/location обновляются **только если** совпадали со старыми значениями activity (локальные оверрайды не трогаются) |
| **Update activity** — смена расписания (`rrule` / время / `activeRange` / `dtstart`) | Будущие события: без платежей → delete (+ attendance); с платежами → `canceled`. Затем генерация + async `syncAttendanceForActivityEvents` |
| **Change assignments / cohort members** | `syncAttendanceForActivityEvents`: добавить/убрать `booked` без `paymentId`; пересобрать auto `event_staff`, сохранив ручные (`isAutoAssigned !== true`) |
| **Update event** → `status: canceled` | Снимается class-reminder job (уведомления) |
| **Delete event** | Обычное удаление (отдельного soft-cancel API нет) |

Детект «расписание изменилось» в update activity сравнивает: `rrule`, `startTime`, `durationMinutes`, `activeRange`, `dtstart`. Изменение **только** `daySlots` при том же `rrule` может **не** считаться сменой расписания — учитывайте при правках UI/API.

---

## Синхронизация состава (`syncAttendanceForActivityEvents`)

Для всех будущих `scheduled` событий activity:

- добавляет недостающих студентов (`booked`);
- удаляет лишних **без** `paymentId`;
- `event_staff`: ручные назначения сохраняются, авто — из текущего staff activity/cohorts.

---

## Фронтенд

- **ScheduleBuilder** — простой / гибкий режим → пишет `scheduleConfig` в форму activity.
- **Activities / Activity detail** — CRUD секций с расписанием.
- **Calendar** — реальные events + слоты из `scheduleConfig` активностей (визуализация); клик/создание идёт в Events API.
- **Schedule page** (`/schedule`) — список ближайших событий (не генератор).

Отдельного UI «Batch Edit серии» / «Cancel as exception» нет: правка одного события — `event-detail` / `CreateEventDialog`; массовая смена серии — через изменение activity schedule.

---

## Ограничения и известный долг

| Тема | Статус |
|------|--------|
| `isException` / причины отмены в БД | Не реализовано |
| `POST /api/events/:id/cancel` | Нет; отмена через `PUT` status или delete |
| Canceled слоты не блокируют реген | Сейчас **блокируют** (любой hit ±1 мин) |
| Оптимизированный SQL дедупа | Сейчас: все events activity в память на каждый слот |
| Batch edit будущих событий (локация/staff пачкой) | Нет отдельного API |
| Сравнение `daySlots` при update schedule | Не входит в `scheduleChanged` |

При доработке отмены «не пересоздавать слот» понадобятся либо `isException`, либо иная семантика дедупа (игнорировать `canceled` без флага исключения).

---

## Быстрая проверка локально

```bash
# API должен быть запущен (поднимает cron)
npm run dev:server

# Разовая генерация на +30 дней
npm run maintenance:run --workspace=apps/server
```

1. Создайте activity с `ScheduleBuilder` + default location + cohort студентов.
2. Убедитесь, что появились `events` и `attendance` (`booked`).
3. Смените дни/время расписания → старые будущие без оплат исчезнут, новые создадутся.
4. Дождитесь часа после `endTime` или проверьте hourly job → статус `completed`.
