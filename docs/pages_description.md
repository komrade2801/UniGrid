# Описание страниц клиентского приложения UniGrid

> Актуально по `apps/client/src/App.tsx` и файлам в `apps/client/src/pages/`.  
> Доступ к защищённым маршрутам — через `ProtectedRoute` и разрешения (не жёстко по роли).  
> Роли влияют на меню (`app-sidebar`) и на то, какие permission’ы выданы роли.

## Содержание

1. [Как устроен роутинг](#как-устроен-роутинг)
2. [Публичные и общие страницы](#публичные-и-общие-страницы)
3. [Основные разделы (permission-gated)](#основные-разделы-permission-gated)
4. [Ролевые алиасы путей](#ролевые-алиасы-путей)
5. [Детальные страницы](#детальные-страницы)
6. [Файлы на диске без маршрута](#файлы-на-диске-без-маршрута)
7. [Особенности реализации](#особенности-реализации)

---

## Как устроен роутинг

| Тип | Примеры | Поведение |
|-----|---------|-----------|
| Без авторизации | `/register` | Рендер без сайдбара |
| Авторизован, без permission | `/`, `/calendar`, `/profile`, `/unauthorized` | Доступны всем залогиненным |
| `ProtectedRoute` | `/events`, `/users`, … | Нужно конкретное разрешение |
| Fallback | любой неизвестный path | `not-found.tsx` |

Стартовый экран после логина — `/calendar`. Страницы подключаются через `React.lazy` (кроме calendar / unauthorized / not-found).

Устаревшие пути **`/classes`**, **`/staff`**, **`/homework`**, **`/settings`** в роутере **не используются**. События — `/events`, пользователи — `/users`, настройки орг. — `/organization/settings`.

---

## Публичные и общие страницы

### Login (вне роутера)
- **Компонент**: `components/login-form.tsx`
- Показывается, если пользователь не авторизован (кроме `/register`).

### Public Registration (`/register`)
- **Файл**: `pages/public-registration.tsx`
- **Доступ**: без авторизации
- Регистрация по query-параметрам `organizationId` (+ опционально `roleId`), форма: ФИО, логин, пароль, email, телефон, telegram.
- Публичный список ролей: `/api/roles/public`.

### Calendar (`/`, `/calendar`)
- **Файл**: `pages/calendar.tsx`
- **Доступ**: все авторизованные
- Режимы календаря, фильтры по локации и активности, создание события (по правам), клик по событию → `/events/:id`.
- Данные: Events / Activities / Locations API.

### Personal Settings (`/profile`)
- **Файл**: `pages/personal-settings.tsx`
- **Доступ**: все авторизованные
- Вкладки: Профиль, Уведомления (в т.ч. Telegram/MAX), Безопасность (логин/пароль), Интерфейс (тема, видимость пунктов меню).

### Unauthorized (`/unauthorized`)
- **Файл**: `pages/unauthorized.tsx`
- Показывается при отсутствии permission на защищённый маршрут; кнопки «На главную» (`/calendar`) и «Назад».

### Not Found (`*`)
- **Файл**: `pages/not-found.tsx`
- 404 для неизвестных путей.

---

## Основные разделы (permission-gated)

### Dashboard (`/dashboard`)
- **Файл**: `pages/owner-dashboard.tsx` (один компонент для всех ролей с `dashboard.view`)
- **Разрешение**: `dashboard.view`
- Вкладки: Обзор / События / Финансы / Отчёты; виджеты; создание события.
- Часть статистики и финансовых блоков пока на мок-данных / legacy endpoints.

### Events / «Занятия» (`/events`)
- **Файл**: `pages/events.tsx`
- **Разрешение**: `schedule.view`
- Список событий: поиск, сортировка, вкладки (сегодня / предстоящие / завершённые; для тренера — иной layout).
- Создание события при `schedule.create`; переход к `/events/:id` и отметке посещаемости.
- Алиас нет: путь `/classes` удалён.

### Attendance (`/events/:id/attendance`)
- **Файл**: `pages/attendance.tsx`
- **Разрешение**: `attendance.mark`
- Статусы: `booked` / `present` / `absent` / `warned` / `late`; заметки; файлы события; сохранение → редирект на `/events`.
- Те же компонент и права на алиасах `/trainer/…` и `/admin/…` (см. ниже).

### Attendance History (`/attendance-history`)
- **Файл**: `pages/attendance-history.tsx`
- **Разрешение**: `attendance.viewHistory`
- История с фильтрами (событие, активность, статус, ученик, даты), экспорт.

### Activities / «Тренировки» (`/activities`)
- **Файл**: `pages/activities.tsx`
- **Разрешение**: `groups.view` (CRUD — `groups.create|edit|delete`)
- Список активностей (секций): архив, расписание (`ScheduleBuilder`), назначение когорт, участники.
- Алиас: `/groups` → тот же компонент.

### Cohorts / «Учебные группы» (`/cohorts`)
- **Файл**: `pages/cohorts.tsx`
- **Разрешение**: `groups.view`
- CRUD когорт (типы: students / staff / mixed), управление участниками, переход к `/cohorts/:id`.

### Participants / «Пользователи» (`/users`)
- **Файл**: `pages/participants.tsx`
- **Разрешение**: `participants.viewProfile` (+ create/edit/delete по отдельным permission)
- Справочник участников: поиск, фильтр по ролям (с учётом `viewStaff` / `viewStudents` / `viewParents`), CRUD, смена пароля.

### Locations (`/locations`)
- **Файл**: `pages/locations.tsx`
- **Разрешение**: `locations.view`
- Карточки локаций, CRUD, метаданные (адрес, вместимость, оборудование).

### Finances (`/finances`)
- **Файл**: `pages/owner-finances.tsx`
- **Разрешение**: `finances.viewPayments`
- Обзор финансов, фильтры, вкладки P&L / транзакции / зарплаты (`SalaryManagement`). Часть графиков — заглушки.

### Payments (`/payments`)
- **Файл**: `pages/admin-payments.tsx`
- **Разрешение**: `finances.viewPayments`
- Админский список платежей, фильтры/вкладки, экспорт через Payments API.

### Documents (`/documents`)
- **Файл**: `pages/admin-documents.tsx`
- **Разрешение**: `documents.view`
- UI проверки документов (pending / approved / rejected); данные в основном mock.

### Reports (`/reports`)
- **Файл**: `pages/owner-reports.tsx`
- **Разрешение**: `reports.view`
- Отчёты: посещаемость, события, локации, тренеры, группы, платежи, атлеты (Reports API).

### Notifications (`/notifications`)
- **Файл**: `pages/admin-notifications.tsx`
- **Разрешение**: `notifications.send` (настройки авто — `notifications.manage`)
- Ручная рассылка, история, настройки авто-уведомлений (Telegram/MAX-каналы на бэкенде).

### Organization Settings (`/organization/settings`)
- **Файл**: `pages/organization-settings.tsx`
- **Разрешение**: `settings.view` (редактирование — `settings.editOrganization` и др.)
- Вкладки: Общие / Роли и права / Конфигурация меню.

### Schedule (`/schedule`)
- **Файл**: `pages/schedule.tsx`
- **Разрешение**: `schedule.view`
- Общее расписание (сегодня / неделя); для родителя — фильтр по когортам/детям; клик → событие.

---

## Ролевые алиасы путей

Один и тот же UI часто открывается по разным URL (удобство меню). Permission проверяется на каждом пути отдельно.

### Trainer

| Путь | Файл | Permission |
|------|------|------------|
| `/trainer/events/:id/attendance` | `attendance.tsx` | `attendance.mark` |
| `/trainer/attendance-history` | `attendance-history.tsx` | `attendance.viewHistory` |
| `/trainer/students` | `trainer-students.tsx` | `participants.viewStudents` |
| `/trainer/schedule` | `schedule.tsx` | `schedule.view` |
| `/trainer/notifications` | `trainer-notifications.tsx` | `notifications.send` |
| `/trainer/reports` | `trainer-reports.tsx` | `reports.viewAttendanceReports` |

- **trainer-students**: «мои ученики», поиск/фильтр по активности, создание ученика.
- **trainer-notifications**: акцент на занятиях «сегодня» и переходе к посещаемости; часть списка — mock.
- **trainer-reports**: отчёт по посещаемости за период.

### Parent

| Путь | Файл | Permission |
|------|------|------------|
| `/parent/schedule` | `schedule.tsx` | `schedule.view` |
| `/parent/payments` | `parent-payments.tsx` | `finances.viewPayments` |
| `/parent/documents` | `parent-documents.tsx` | `documents.view` |

- **parent-payments**: выбор ребёнка, обзор баланса, оплата (подписка/разовое/пакет), SBP QR / intents API.
- **parent-documents**: чеклист и загрузка — в основном mock UI.

### Student

| Путь | Файл | Permission |
|------|------|------------|
| `/student/statistics` | `student-statistics.tsx` | `statistics.viewOwn` |

- Статистика посещаемости / прогресса за период (all / month / week).

### Admin (алиасы)

| Путь | Файл | Permission |
|------|------|------------|
| `/admin/events/:id/attendance` | `attendance.tsx` | `attendance.mark` |
| `/admin/attendance-history` | `attendance-history.tsx` | `attendance.viewHistory` |
| `/admin/locations` | `locations.tsx` | `locations.view` |
| `/admin/payments` | `admin-payments.tsx` | `finances.viewPayments` |
| `/admin/documents` | `admin-documents.tsx` | `documents.view` |
| `/admin/notifications` | `admin-notifications.tsx` | `notifications.send` |

---

## Детальные страницы

### Event Detail (`/events/:id`)
- **Файл**: `pages/event-detail.tsx`
- **Разрешение**: `schedule.view`
- Метаданные события, локация, статус, связанная активность, тренеры, участники, переход к посещаемости, редактирование/удаление (по правам).

### Activity Detail (`/activities/:id`)
- **Файл**: `pages/activity-detail.tsx`
- **Разрешение**: `groups.view`
- Карточка секции: расписание, локация, когорты, staff/students, edit/archive/delete.

### Cohort Detail (`/cohorts/:id`)
- **Файл**: `pages/cohort-detail.tsx`
- **Разрешение**: `groups.view`
- Вкладки: основная информация и участники; связанные активности и события; управление составом.

### Location Detail (`/locations/:id`)
- **Файл**: `pages/location-detail.tsx`
- **Разрешение**: `locations.view`
- Детали локации, оборудование, связанные активности и события.

### Participant Profile (`/users/:id`)
- **Файл**: `pages/participant-profile.tsx`
- **Разрешение**: `participants.viewProfile`
- Профиль участника: контакты, когорты, активности с днями расписания.

---

## Файлы на диске без маршрута

Не подключены в `App.tsx` (legacy / черновики). **Не считать частью текущего UI:**

| Файл | Комментарий |
|------|-------------|
| `admin-dashboard.tsx`, `trainer-dashboard.tsx`, `parent-dashboard.tsx`, `student-dashboard.tsx` | Дашборды по ролям; в роутере один `owner-dashboard` на `/dashboard` |
| `admin-locations.tsx`, `owner-locations.tsx`, `owner-participants.tsx` | Заменены общими `locations` / `participants` |
| `owner-salary-settings.tsx`, `admin-salary-settings.tsx` | Зарплата — через `SalaryManagement` в `owner-finances` |
| `student-profile.tsx` | Профиль — `/users/:id` → `participant-profile` |
| `student-homework.tsx`, `parent-homework.tsx` | Маршрутов `/homework` нет |

Имеет смысл удалить в отдельной задаче по чистке клиента (аналогично `pages/legacy/`).

---

## Особенности реализации

### Permission, не роль
Доступ задаётся строками вроде `schedule.view`, `groups.create`. Роль только определяет набор permission’ов. UI-элементы дополнительно режутся через `PermissionGate` / `useCan`.

### Scope на бэкенде
Списки событий, локаций, активностей фильтруются на API по scope membership (тренер видит «свои» данные и т.д.).

### Универсальные страницы
Один файл на несколько ролей и путей: `events`, `attendance`, `locations`, `participants`, `schedule`, `admin-payments`, `admin-notifications`.

### Адаптив и навигация
`useIsMobile` для mobile/desktop layout; кнопки «Назад» через навигационные хелперы; деталки открываются кликом из списков.
