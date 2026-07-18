-- UniGrid schema snapshot (documentation only)
-- Source of truth: packages/shared/schema.ts
-- Do not apply this file as a migration; use Drizzle migrations in apps/server/drizzle/

-- =========================================================
-- ENUMS
-- =========================================================

CREATE TYPE payment_direction AS ENUM ('income', 'expense');

CREATE TYPE payment_category AS ENUM (
  'subscription_sale',
  'single_visit_sale',
  'package_sale',
  'salary_payout',
  'salary_accrual',
  'refund',
  'rent'
);

CREATE TYPE cohort_type AS ENUM ('students', 'staff', 'mixed');

CREATE TYPE event_status AS ENUM ('scheduled', 'completed', 'canceled');

CREATE TYPE attendance_status AS ENUM ('booked', 'present', 'absent', 'warned', 'late');

CREATE TYPE notification_channel AS ENUM ('telegram', 'max');

CREATE TYPE notification_delivery_status AS ENUM ('queued', 'sent', 'failed', 'skipped');

CREATE TYPE notification_campaign_type AS ENUM ('manual', 'attendance_report', 'system');

CREATE TYPE notification_recipient_group AS ENUM (
  'all',
  'students',
  'parents',
  'trainers',
  'admins',
  'custom'
);

CREATE TYPE in_app_notification_type AS ENUM (
  'manual',
  'class_reminder_60m',
  'absence_marked',
  'payment_received',
  'attendance_illness',
  'attendance_late'
);

-- =========================================================
-- 1. AUTH / PEOPLE
-- =========================================================

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  login varchar(255) UNIQUE NOT NULL,
  email varchar(255) UNIQUE,
  password_hash varchar(255) NOT NULL,
  full_name varchar(255) NOT NULL,
  phone varchar(50) UNIQUE,
  avatar_url text,
  profile_data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_relationships (
  parent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relationship_type varchar(50) NOT NULL,
  PRIMARY KEY (parent_id, child_id)
);

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  name varchar(255) NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  settings jsonb NOT NULL DEFAULT '{"currency":"RUB"}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  permissions_config jsonb NOT NULL DEFAULT '{}',
  is_editable boolean NOT NULL DEFAULT true
);

CREATE TABLE organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  custom_permissions_override jsonb DEFAULT '{}',
  internal_profile_data jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

-- =========================================================
-- 1.1 NOTIFICATIONS / MESSENGERS
-- =========================================================

CREATE TABLE in_app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type in_app_notification_type NOT NULL,
  title varchar(255) NOT NULL,
  message text NOT NULL,
  action_url varchar(1024),
  metadata jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE TABLE telegram_link_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(128) NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE telegram_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chat_id varchar(32) NOT NULL,
  username varchar(255),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, organization_id),
  UNIQUE (chat_id)
);

CREATE TABLE max_link_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(128) NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE max_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  max_user_id varchar(32) NOT NULL,
  chat_id varchar(32) NOT NULL,
  username varchar(255),
  name varchar(255),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, organization_id),
  UNIQUE (max_user_id),
  UNIQUE (chat_id)
);

CREATE TABLE notification_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by_member_id uuid REFERENCES organization_members(id) ON DELETE SET NULL,
  type notification_campaign_type NOT NULL DEFAULT 'manual',
  recipient_group notification_recipient_group NOT NULL,
  channel notification_channel NOT NULL DEFAULT 'telegram',
  message text NOT NULL,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  campaign_id uuid REFERENCES notification_campaigns(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel notification_channel NOT NULL DEFAULT 'telegram',
  status notification_delivery_status NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- 2. COHORTS
-- =========================================================

CREATE TABLE participant_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  type cohort_type NOT NULL,
  description text,
  tags varchar[],
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE participant_group_members (
  participant_group_id uuid NOT NULL REFERENCES participant_groups(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (participant_group_id, member_id)
);

-- =========================================================
-- 3. LOCATIONS
-- =========================================================

CREATE TABLE locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz
);

CREATE TABLE member_locations (
  member_id uuid NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  PRIMARY KEY (member_id, location_id)
);

-- =========================================================
-- 4. ACTIVITIES
-- =========================================================

CREATE TABLE activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  default_location_id uuid REFERENCES locations(id) ON DELETE RESTRICT,
  schedule_config jsonb NOT NULL DEFAULT '{}',
  materials jsonb NOT NULL DEFAULT '{}',
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz
);

CREATE TABLE activity_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  member_id uuid REFERENCES organization_members(id) ON DELETE CASCADE,
  participant_group_id uuid REFERENCES participant_groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- 5. EVENTS
-- =========================================================

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  activity_id uuid REFERENCES activities(id) ON DELETE RESTRICT,
  location_id uuid NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
  title varchar(255) NOT NULL,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  status event_status NOT NULL DEFAULT 'scheduled',
  original_event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  event_staff jsonb DEFAULT '[]',
  materials jsonb DEFAULT '{}',
  notes text
);

-- =========================================================
-- 6. SUBSCRIPTIONS / ATTENDANCE / FINANCE
-- =========================================================

CREATE TABLE student_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  student_id uuid NOT NULL REFERENCES organization_members(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  sessions_total integer,
  sessions_left integer,
  access_rules jsonb NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES organization_members(id) ON DELETE RESTRICT,
  status attendance_status NOT NULL DEFAULT 'booked',
  payment_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, student_id)
);

CREATE TABLE transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  amount decimal(12, 2) NOT NULL,
  method varchar(50) NOT NULL,
  provider varchar(50),
  provider_id varchar(255),
  pay_url varchar(1024),
  qr_text text,
  provider_data jsonb DEFAULT '{}',
  expires_at timestamptz,
  status varchar(50) NOT NULL DEFAULT 'pending',
  processed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  direction payment_direction NOT NULL,
  category payment_category NOT NULL,
  user_payer_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  member_recipient_id uuid REFERENCES organization_members(id) ON DELETE RESTRICT,
  student_id uuid REFERENCES organization_members(id) ON DELETE RESTRICT,
  subscription_id uuid REFERENCES student_subscriptions(id) ON DELETE RESTRICT,
  event_id uuid REFERENCES events(id) ON DELETE RESTRICT,
  attendance_id uuid REFERENCES attendance(id) ON DELETE RESTRICT,
  amount_base decimal(10, 2) NOT NULL,
  amount_adjustment decimal(10, 2) DEFAULT 0,
  amount_final decimal(10, 2) NOT NULL,
  calculation_details jsonb DEFAULT '{}',
  transaction_id uuid REFERENCES transactions(id) ON DELETE RESTRICT,
  status varchar(50) NOT NULL DEFAULT 'pending',
  due_at timestamptz,
  paid_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE salary_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  staff_id uuid NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  rules_config jsonb NOT NULL DEFAULT '[]',
  is_active boolean NOT NULL DEFAULT true
);
