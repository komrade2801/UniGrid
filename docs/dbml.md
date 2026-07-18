# Схема базы данных UniGrid (DBML)

> **Источник правды:** [`packages/shared/schema.ts`](../packages/shared/schema.ts) (Drizzle).  
> Этот файл — документированное отражение схемы для чтения и визуализации (dbdiagram.io).  
> SQL-снимок: [`docs/DB/Unigrid.sql`](./DB/Unigrid.sql).

```dbml
Project UniGrid {
  database_type: 'PostgreSQL'
  Note: 'Синхронизировано с packages/shared/schema.ts. Attendance: warned (не sick). Payments: package_sale, student_id, attendance_id. Уведомления: Telegram + MAX + in-app.'
}

// =========================================================
// ENUMS
// =========================================================

Enum payment_direction {
  income
  expense
}

Enum payment_category {
  subscription_sale
  single_visit_sale
  package_sale
  salary_payout
  salary_accrual
  refund
  rent
}

Enum cohort_type {
  students
  staff
  mixed
}

Enum event_status {
  scheduled
  completed
  canceled
}

Enum attendance_status {
  booked
  present
  absent
  warned
  late
}

Enum notification_channel {
  telegram
  max
}

Enum notification_delivery_status {
  queued
  sent
  failed
  skipped
}

Enum notification_campaign_type {
  manual
  attendance_report
  system
}

Enum notification_recipient_group {
  all
  students
  parents
  trainers
  admins
  custom
}

Enum in_app_notification_type {
  manual
  class_reminder_60m
  absence_marked
  payment_received
  attendance_illness
  attendance_late
}

// =========================================================
// 1. АВТОРИЗАЦИЯ И ЛЮДИ
// =========================================================

Table users {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  login varchar(255) [unique, not null, note: 'Вход по login + password']
  email varchar(255) [unique, note: 'Опционален']
  password_hash varchar(255) [not null]
  full_name varchar(255) [not null]
  phone varchar(50) [unique, note: 'Опционален, уникален']
  avatar_url text
  profile_data jsonb [not null, default: '{}', note: 'theme, language, bio, telegram, notificationPreferences, menuVisibility, anthropometry, …']
  created_at timestamptz [default: `now()`, not null]
}

Table user_relationships {
  parent_id uuid [not null]
  child_id uuid [not null]
  relationship_type varchar(50) [not null, note: 'mother, father, guardian, …']

  indexes {
    (parent_id, child_id) [pk]
  }
}

Table organizations {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  name varchar(255) [not null]
  owner_id uuid [not null]
  settings jsonb [not null, default: '{"currency":"RUB"}', note: 'currency, timezone, branding, notifications, phone, email, address, workingHours, menuConfig']
  created_at timestamptz [default: `now()`, not null]
}

Table roles {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [null, note: 'NULL = системный шаблон роли']
  name varchar(100) [not null]
  permissions_config jsonb [not null, default: '{}']
  is_editable boolean [default: true, not null]
}

Table organization_members {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  user_id uuid [not null]
  role_id uuid [not null]
  is_active boolean [default: true, not null]
  custom_permissions_override jsonb [default: '{}']
  internal_profile_data jsonb [default: '{}', note: 'sportData, docs, notes']
  created_at timestamptz [default: `now()`, not null]

  indexes {
    (organization_id, user_id) [unique]
  }
}

// =========================================================
// 1.1. УВЕДОМЛЕНИЯ / TELEGRAM / MAX / IN-APP
// =========================================================

Table in_app_notifications {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  user_id uuid [not null]
  type in_app_notification_type [not null]
  title varchar(255) [not null]
  message text [not null]
  action_url varchar(1024)
  metadata jsonb [default: '{}']
  created_at timestamptz [default: `now()`, not null]
  read_at timestamptz
}

Table telegram_link_tokens {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid
  user_id uuid [not null]
  token_hash varchar(128) [not null]
  expires_at timestamptz [not null]
  used_at timestamptz
  created_at timestamptz [default: `now()`, not null]
}

Table telegram_links {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid
  user_id uuid [not null]
  chat_id varchar(32) [not null]
  username varchar(255)
  created_at timestamptz [default: `now()`, not null]
  revoked_at timestamptz

  indexes {
    (user_id, organization_id) [unique]
    (chat_id) [unique]
  }
}

Table max_link_tokens {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid
  user_id uuid [not null]
  token_hash varchar(128) [not null]
  expires_at timestamptz [not null]
  used_at timestamptz
  created_at timestamptz [default: `now()`, not null]
}

Table max_links {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid
  user_id uuid [not null]
  max_user_id varchar(32) [not null]
  chat_id varchar(32) [not null]
  username varchar(255)
  name varchar(255)
  created_at timestamptz [default: `now()`, not null]
  revoked_at timestamptz

  indexes {
    (user_id, organization_id) [unique]
    (max_user_id) [unique]
    (chat_id) [unique]
  }
}

Table notification_campaigns {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  created_by_member_id uuid [null, note: 'SET NULL при удалении member']
  type notification_campaign_type [default: 'manual', not null]
  recipient_group notification_recipient_group [not null]
  channel notification_channel [default: 'telegram', not null]
  message text [not null]
  metadata jsonb [default: '{}']
  created_at timestamptz [default: `now()`, not null]
}

Table notification_deliveries {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  campaign_id uuid
  organization_id uuid [not null]
  user_id uuid [not null]
  channel notification_channel [default: 'telegram', not null]
  status notification_delivery_status [default: 'queued', not null]
  attempts int [default: 0, not null]
  error text
  sent_at timestamptz
  created_at timestamptz [default: `now()`, not null]
}

// =========================================================
// 2. КОГОРТЫ
// =========================================================

Table participant_groups {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  name varchar(255) [not null]
  type cohort_type [not null]
  description text
  tags varchar[] 
  is_archived boolean [default: false, not null]
  archived_at timestamptz
  created_at timestamptz [default: `now()`, not null]
}

Table participant_group_members {
  participant_group_id uuid [not null]
  member_id uuid [not null]
  added_at timestamptz [default: `now()`, not null]

  indexes {
    (participant_group_id, member_id) [pk]
  }
}

// =========================================================
// 3. ЛОКАЦИИ
// =========================================================

Table locations {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  name varchar(255) [not null]
  metadata jsonb [not null, default: '{}', note: 'address, capacity, area, equipment, amenities']
  is_archived boolean [default: false, not null]
  archived_at timestamptz
}

Table member_locations {
  member_id uuid [not null]
  location_id uuid [not null]

  indexes {
    (member_id, location_id) [pk]
  }
}

// =========================================================
// 4. АКТИВНОСТИ И ПРИВЯЗКИ
// =========================================================

Table activities {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  name varchar(255) [not null]
  default_location_id uuid
  schedule_config jsonb [not null, default: '{}', note: 'RRULE / расписание генератора']
  materials jsonb [not null, default: '{}']
  is_archived boolean [default: false, not null]
  archived_at timestamptz
}

Table activity_assignments {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  activity_id uuid [not null]
  member_id uuid [null, note: 'Staff']
  participant_group_id uuid [null, note: 'Студенты / группа']
  created_at timestamptz [default: `now()`, not null]

  Note: 'Связывает активность с исполнителями (member) или потребителями (participant_group)'
}

// =========================================================
// 5. СОБЫТИЯ (КАЛЕНДАРЬ)
// =========================================================

Table events {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  activity_id uuid [null, note: 'NULL = разовое событие']
  location_id uuid [not null]
  title varchar(255) [not null]
  start_time timestamptz [not null]
  end_time timestamptz [not null]
  status event_status [default: 'scheduled', not null]
  original_event_id uuid [null, note: 'История переносов; ON DELETE SET NULL']
  event_staff jsonb [default: '[]', note: '''
    Пустой массив → staff из activity_assignments.
    Иначе полный override:
    [{ "memberId", "role": "head_coach"|"assistant"|"substitute", "customRate"?, "isAutoAssigned"? }]
  ''']
  materials jsonb [default: '{}']
  notes text

  Note: 'Отмена через status=canceled. Полей is_exception / cancellation_* в схеме нет.'
}

// =========================================================
// 6. ПОДПИСКИ, ПОСЕЩАЕМОСТЬ, ФИНАНСЫ
// =========================================================

Table student_subscriptions {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  student_id uuid [not null]
  organization_id uuid [not null]
  name varchar(255) [not null]
  start_date date [not null]
  end_date date [not null]
  sessions_total int [null, note: 'NULL = unlimited']
  sessions_left int
  access_rules jsonb [not null, default: '{}']
  is_active boolean [default: true, not null]
}

Table attendance {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  event_id uuid [not null]
  student_id uuid [not null]
  status attendance_status [default: 'booked', not null, note: 'booked | present | absent | warned | late']
  payment_id uuid [null, note: 'В Drizzle без .references(); связь на уровне приложения / relations']
  updated_at timestamptz [default: `now()`, not null]

  indexes {
    (event_id, student_id) [unique, note: 'Один студент — одно событие']
  }
}

Table transactions {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  amount decimal(12,2) [not null]
  method varchar(50) [not null]
  provider varchar(50)
  provider_id varchar(255)
  pay_url varchar(1024)
  qr_text text
  provider_data jsonb [default: '{}']
  expires_at timestamptz
  status varchar(50) [default: 'pending', not null]
  processed_at timestamptz [default: `now()`, not null]
  updated_at timestamptz [default: `now()`, not null]
}

Table payments {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  organization_id uuid [not null]
  direction payment_direction [not null]
  category payment_category [not null]
  user_payer_id uuid
  member_recipient_id uuid
  student_id uuid [null, note: 'organization_members — студент, к которому относится платёж']
  subscription_id uuid
  event_id uuid
  attendance_id uuid
  amount_base decimal(10,2) [not null]
  amount_adjustment decimal(10,2) [default: 0]
  amount_final decimal(10,2) [not null]
  calculation_details jsonb [default: '{}']
  transaction_id uuid
  status varchar(50) [default: 'pending', not null]
  due_at timestamptz
  paid_at timestamptz
  updated_at timestamptz [default: `now()`, not null]
  created_at timestamptz [default: `now()`, not null]
}

Table salary_settings {
  id uuid [pk, default: `gen_random_uuid()`, not null]
  staff_id uuid [not null]
  rules_config jsonb [not null, default: '[]', note: '[{ type, amount, conditions? }]']
  is_active boolean [default: true, not null]
}

// =========================================================
// СВЯЗИ (ON DELETE)
// =========================================================

// AUTH
Ref: organizations.owner_id > users.id [delete: restrict]
Ref: user_relationships.parent_id > users.id [delete: cascade]
Ref: user_relationships.child_id > users.id [delete: cascade]

// ROLES & MEMBERS
Ref: roles.organization_id > organizations.id [delete: cascade]
Ref: organization_members.organization_id > organizations.id [delete: cascade]
Ref: organization_members.user_id > users.id [delete: restrict]
Ref: organization_members.role_id > roles.id [delete: restrict]

// NOTIFICATIONS
Ref: in_app_notifications.organization_id > organizations.id [delete: cascade]
Ref: in_app_notifications.user_id > users.id [delete: cascade]

Ref: telegram_link_tokens.organization_id > organizations.id [delete: cascade]
Ref: telegram_link_tokens.user_id > users.id [delete: cascade]
Ref: telegram_links.organization_id > organizations.id [delete: cascade]
Ref: telegram_links.user_id > users.id [delete: cascade]

Ref: max_link_tokens.organization_id > organizations.id [delete: cascade]
Ref: max_link_tokens.user_id > users.id [delete: cascade]
Ref: max_links.organization_id > organizations.id [delete: cascade]
Ref: max_links.user_id > users.id [delete: cascade]

Ref: notification_campaigns.organization_id > organizations.id [delete: cascade]
Ref: notification_campaigns.created_by_member_id > organization_members.id [delete: set null]
Ref: notification_deliveries.campaign_id > notification_campaigns.id [delete: cascade]
Ref: notification_deliveries.organization_id > organizations.id [delete: cascade]
Ref: notification_deliveries.user_id > users.id [delete: cascade]

// COHORTS
Ref: participant_groups.organization_id > organizations.id [delete: cascade]
Ref: participant_group_members.participant_group_id > participant_groups.id [delete: cascade]
Ref: participant_group_members.member_id > organization_members.id [delete: cascade]

// LOCATIONS
Ref: locations.organization_id > organizations.id [delete: cascade]
Ref: member_locations.member_id > organization_members.id [delete: cascade]
Ref: member_locations.location_id > locations.id [delete: cascade]

// ACTIVITIES
Ref: activities.organization_id > organizations.id [delete: cascade]
Ref: activities.default_location_id > locations.id [delete: restrict]
Ref: activity_assignments.activity_id > activities.id [delete: cascade]
Ref: activity_assignments.member_id > organization_members.id [delete: cascade]
Ref: activity_assignments.participant_group_id > participant_groups.id [delete: cascade]

// EVENTS
Ref: events.organization_id > organizations.id [delete: cascade]
Ref: events.activity_id > activities.id [delete: restrict]
Ref: events.location_id > locations.id [delete: restrict]
Ref: events.original_event_id > events.id [delete: set null]

// SUBSCRIPTIONS & ATTENDANCE
Ref: student_subscriptions.student_id > organization_members.id [delete: restrict]
Ref: student_subscriptions.organization_id > organizations.id [delete: cascade]
Ref: attendance.event_id > events.id [delete: restrict]
Ref: attendance.student_id > organization_members.id [delete: restrict]

// FINANCE
Ref: transactions.organization_id > organizations.id [delete: cascade]
Ref: payments.organization_id > organizations.id [delete: cascade]
Ref: payments.user_payer_id > users.id [delete: restrict]
Ref: payments.member_recipient_id > organization_members.id [delete: restrict]
Ref: payments.student_id > organization_members.id [delete: restrict]
Ref: payments.subscription_id > student_subscriptions.id [delete: restrict]
Ref: payments.event_id > events.id [delete: restrict]
Ref: payments.attendance_id > attendance.id [delete: restrict]
Ref: payments.transaction_id > transactions.id [delete: restrict]
Ref: salary_settings.staff_id > organization_members.id [delete: cascade]
```

## Краткие отличия от старой v6.3-доки

| Было в старом DBML | Сейчас в `schema.ts` |
|--------------------|----------------------|
| `attendance_status.sick` | `warned` |
| нет `package_sale` | есть |
| `users.phone` без unique | `unique` |
| нет таблиц уведомлений | Telegram / MAX / in-app / campaigns / deliveries |
| урезанный `transactions` | `provider`, `pay_url`, `qr_text`, `provider_data`, `expires_at`, `updated_at` |
| урезанный `payments` | `student_id`, `attendance_id`, `due_at`, `paid_at`, `updated_at` |
| `is_exception` на events | нет (только `status` + `original_event_id`) |
