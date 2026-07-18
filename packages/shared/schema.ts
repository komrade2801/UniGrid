import { 
  pgTable, 
  text, 
  varchar, 
  boolean, 
  jsonb, 
  uuid, 
  timestamp, 
  date, 
  decimal, 
  integer, 
  primaryKey,
  unique,
  pgEnum
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { relations } from "drizzle-orm";
import { z } from "zod";

// =========================================================
// ENUMS
// =========================================================

export const paymentDirectionEnum = pgEnum("payment_direction", ["income", "expense"]);

export const paymentCategoryEnum = pgEnum("payment_category", [
  "subscription_sale",
  "single_visit_sale", 
  "package_sale",
  "salary_payout",
  "salary_accrual",
  "refund",
  "rent"
]);

export const cohortTypeEnum = pgEnum("cohort_type", ["students", "staff", "mixed"]);

export const eventStatusEnum = pgEnum("event_status", ["scheduled", "completed", "canceled"]);

// v6.3: Статусы участия
// 'booked' - записан, но событие еще не началось (или результат не внесен)
export const attendanceStatusEnum = pgEnum("attendance_status", [
  "booked",    
  "present",   
  "absent",    // Прогул
  "warned",    // Предупредил (уважительная причина)
  "late"       
]);

// =========================================================
// 1. АВТОРИЗАЦИЯ И ЛЮДИ
// =========================================================

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  login: varchar("login", { length: 255 }).unique().notNull(),
  email: varchar("email", { length: 255 }).unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  fullName: varchar("full_name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 50 }).unique(),
  avatarUrl: text("avatar_url"),
  profileData: jsonb("profile_data").$type<UserProfileData>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type UserProfileData = {
  theme?: "light" | "dark" | "system";
  language?: string;
  // Backward-compatible contacts block (used in some docs/old UI)
  contacts?: { telegram?: string; whatsapp?: string };
  // Current UI/API usage (see organization-members dto/handlers)
  bio?: string;
  telegram?: string; // username without @ (optional, purely informational)
  birthDate?: string;
  address?: string;
  notificationPreferences?: {
    email?: boolean;
    push?: boolean;
    sms?: boolean;
    telegram?: boolean;
    max?: boolean;
    /**
     * Для родителя: подписка на авто-уведомления по конкретному ребёнку (ключ = child userId).
     * Если ключ отсутствует, считаем подписку включенной (backward-compatible default).
     */
    childNotifications?: Record<string, boolean>;
    classReminders?: boolean;
    paymentNotifications?: boolean;
    documentNotifications?: boolean;
    absenceReminders?: boolean;
  };
  /** Видимость разделов в навигации (настройки «Интерфейс» в профиле). true = показывать, false = скрыть. */
  menuVisibility?: Record<string, boolean>;
  anthropometry?: { heightCm?: number; weightKg?: number; clothingSizeEu?: string };
};

export const userRelationships = pgTable("user_relationships", {
  parentId: uuid("parent_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  childId: uuid("child_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  relationshipType: varchar("relationship_type", { length: 50 }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.parentId, table.childId] }),
]);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  settings: jsonb("settings").$type<OrganizationSettings>().notNull().default({ currency: "RUB" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type OrganizationSettings = {
  currency: string;
  timezone?: string;
  branding?: { logoUrl?: string; primaryColor?: string };
  integrations?: {
    telegramBotToken?: string;
  };
  notifications?: {
    classReminders?: boolean;
    paymentNotifications?: boolean;
    documentNotifications?: boolean;
    absenceReminders?: boolean;
    weeklyReports?: boolean;
  };
  // Контактная информация
  phone?: string;
  email?: string;
  address?: string;
  // Рабочие часы
  workingHours?: {
    start?: string; // формат HH:mm
    end?: string; // формат HH:mm
  };
  // Конфигурация меню
  menuConfig?: {
    calendar?: boolean;
    dashboard?: boolean;
    finances?: boolean;
    [key: string]: boolean | undefined;
  };
  // Типы подписок (для совместимости с seed)
  subscriptionTypes?: string[];
};

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  permissionsConfig: jsonb("permissions_config").notNull().default({}),
  isEditable: boolean("is_editable").default(true).notNull(),
});

export const organizationMembers = pgTable("organization_members", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "restrict" }),
  isActive: boolean("is_active").default(true).notNull(),
  customPermissionsOverride: jsonb("custom_permissions_override").default({}),
  internalProfileData: jsonb("internal_profile_data").$type<{
    sportData?: { rank?: string };
    docs?: { contractNumber?: string };
    notes?: string;
  }>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.userId),
]);

// =========================================================
// 1.1. УВЕДОМЛЕНИЯ / TELEGRAM
// =========================================================

export const notificationChannelEnum = pgEnum("notification_channel", ["telegram", "max"]);
export const notificationDeliveryStatusEnum = pgEnum("notification_delivery_status", [
  "queued",
  "sent",
  "failed",
  "skipped",
]);
export const notificationCampaignTypeEnum = pgEnum("notification_campaign_type", [
  "manual",
  "attendance_report",
  "system",
]);
export const notificationRecipientGroupEnum = pgEnum("notification_recipient_group", [
  "all",
  "students",
  "parents",
  "trainers",
  "admins",
  "custom",
]);

export const inAppNotificationTypeEnum = pgEnum("in_app_notification_type", [
  "manual",
  "class_reminder_60m",
  "absence_marked",
  "payment_received",
  "attendance_illness",
  "attendance_late",
]);

export const inAppNotifications = pgTable("in_app_notifications", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: inAppNotificationTypeEnum("type").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message").notNull(),
  actionUrl: varchar("action_url", { length: 1024 }),
  metadata: jsonb("metadata").default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
});

export const telegramLinkTokens = pgTable("telegram_link_tokens", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const telegramLinks = pgTable("telegram_links", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  chatId: varchar("chat_id", { length: 32 }).notNull(),
  username: varchar("username", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [
  unique().on(table.userId, table.organizationId),
  unique().on(table.chatId),
]);

export const maxLinkTokens = pgTable("max_link_tokens", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const maxLinks = pgTable("max_links", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  maxUserId: varchar("max_user_id", { length: 32 }).notNull(),
  chatId: varchar("chat_id", { length: 32 }).notNull(),
  username: varchar("username", { length: 255 }),
  name: varchar("name", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [
  unique().on(table.userId, table.organizationId),
  unique().on(table.maxUserId),
  unique().on(table.chatId),
]);

export const notificationCampaigns = pgTable("notification_campaigns", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  createdByMemberId: uuid("created_by_member_id").references(() => organizationMembers.id, { onDelete: "set null" }),
  type: notificationCampaignTypeEnum("type").default("manual").notNull(),
  recipientGroup: notificationRecipientGroupEnum("recipient_group").notNull(),
  channel: notificationChannelEnum("channel").default("telegram").notNull(),
  message: text("message").notNull(),
  metadata: jsonb("metadata").default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const notificationDeliveries = pgTable("notification_deliveries", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  campaignId: uuid("campaign_id").references(() => notificationCampaigns.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  channel: notificationChannelEnum("channel").default("telegram").notNull(),
  status: notificationDeliveryStatusEnum("status").default("queued").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  error: text("error"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// =========================================================
// 2. КОГОРТЫ
// =========================================================

export const participantGroups = pgTable("participant_groups", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  type: cohortTypeEnum("type").notNull(),
  description: text("description"),
  tags: varchar("tags").array(),
  isArchived: boolean("is_archived").default(false).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const participantGroupMembers = pgTable("participant_group_members", {
  participantGroupId: uuid("participant_group_id").notNull().references(() => participantGroups.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => organizationMembers.id, { onDelete: "cascade" }),
  addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.participantGroupId, table.memberId] }),
]);

// =========================================================
// 3. ЛОКАЦИИ
// =========================================================

export const locations = pgTable("locations", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  metadata: jsonb("metadata").$type<LocationMetadata>().notNull().default({}),
  isArchived: boolean("is_archived").default(false).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const locationMetadataSchema = z.object({
  address: z.string().optional(),
  capacity: z.number().optional(),
  area: z.number().optional(),
  equipment: z.array(z.string()).optional(),
  amenities: z.array(z.string()).optional(),
}).passthrough();

export type LocationMetadata = z.infer<typeof locationMetadataSchema>;

export const memberLocations = pgTable("member_locations", {
  memberId: uuid("member_id").notNull().references(() => organizationMembers.id, { onDelete: "cascade" }),
  locationId: uuid("location_id").notNull().references(() => locations.id, { onDelete: "cascade" }),
}, (table) => [
  primaryKey({ columns: [table.memberId, table.locationId] }),
]);

// =========================================================
// 4. АКТИВНОСТИ (ШАБЛОНЫ)
// =========================================================

export const activities = pgTable("activities", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  defaultLocationId: uuid("default_location_id").references(() => locations.id, { onDelete: "restrict" }),
  scheduleConfig: jsonb("schedule_config").notNull().default({}),
  materials: jsonb("materials").notNull().default({}),
  isArchived: boolean("is_archived").default(false).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const activityAssignments = pgTable("activity_assignments", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  activityId: uuid("activity_id").notNull().references(() => activities.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").references(() => organizationMembers.id, { onDelete: "cascade" }),
  participantGroupId: uuid("participant_group_id").references(() => participantGroups.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// =========================================================
// 5. СОБЫТИЯ
// =========================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const events: any = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  
  // v6.3: Nullable activityId для разовых событий
  activityId: uuid("activity_id").references(() => activities.id, { onDelete: "restrict" }),
  locationId: uuid("location_id").notNull().references(() => locations.id, { onDelete: "restrict" }),
  
  title: varchar("title", { length: 255 }).notNull(),
  startTime: timestamp("start_time", { withTimezone: true }).notNull(),
  endTime: timestamp("end_time", { withTimezone: true }).notNull(),
  status: eventStatusEnum("status").default("scheduled").notNull(),
  
  originalEventId: uuid("original_event_id").references(() => events.id, { onDelete: "set null" }),
  
  // v6.3: Staff override (JSONB)
  eventStaff: jsonb("event_staff").$type<EventStaff[]>().default([]),
  
  materials: jsonb("materials").default({}),
  notes: text("notes"),
});

export type EventStaff = {
  memberId: string;
  role: "head_coach" | "assistant" | "substitute";
  customRate?: number;
  isAutoAssigned?: boolean;
};

// =========================================================
// 6. ЗАПИСЬ И ПОСЕЩАЕМОСТЬ
// =========================================================

export const studentSubscriptions = pgTable("student_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  studentId: uuid("student_id").notNull().references(() => organizationMembers.id, { onDelete: "restrict" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  sessionsTotal: integer("sessions_total"),
  sessionsLeft: integer("sessions_left"),
  accessRules: jsonb("access_rules").notNull().default({}),
  isActive: boolean("is_active").default(true).notNull(),
});

export const attendance = pgTable("attendance", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "restrict" }),
  studentId: uuid("student_id").notNull().references(() => organizationMembers.id, { onDelete: "restrict" }),
  
  // v6.3: 'booked' для записи, остальные для факта
  status: attendanceStatusEnum("status").default("booked").notNull(),
  
  paymentId: uuid("payment_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  // Защита от дублей: один студент не может быть записан дважды на одно событие
  unique().on(table.eventId, table.studentId),
]);

export const transactions = pgTable("transactions", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  method: varchar("method", { length: 50 }).notNull(),
  provider: varchar("provider", { length: 50 }),
  providerId: varchar("provider_id", { length: 255 }),
  payUrl: varchar("pay_url", { length: 1024 }),
  qrText: text("qr_text"),
  providerData: jsonb("provider_data").default({}),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: varchar("status", { length: 50 }).default("pending").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  direction: paymentDirectionEnum("direction").notNull(),
  category: paymentCategoryEnum("category").notNull(),
  
  userPayerId: uuid("user_payer_id").references(() => users.id, { onDelete: "restrict" }),
  memberRecipientId: uuid("member_recipient_id").references(() => organizationMembers.id, { onDelete: "restrict" }),
  studentId: uuid("student_id").references(() => organizationMembers.id, { onDelete: "restrict" }),
  
  subscriptionId: uuid("subscription_id").references(() => studentSubscriptions.id, { onDelete: "restrict" }),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "restrict" }),
  attendanceId: uuid("attendance_id").references(() => attendance.id, { onDelete: "restrict" }),
  
  amountBase: decimal("amount_base", { precision: 10, scale: 2 }).notNull(),
  amountAdjustment: decimal("amount_adjustment", { precision: 10, scale: 2 }).default("0"),
  amountFinal: decimal("amount_final", { precision: 10, scale: 2 }).notNull(),
  calculationDetails: jsonb("calculation_details").default({}),
  transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "restrict" }),
  
  status: varchar("status", { length: 50 }).default("pending").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const salarySettings = pgTable("salary_settings", {
  id: uuid("id").primaryKey().defaultRandom().notNull(),
  staffId: uuid("staff_id").notNull().references(() => organizationMembers.id, { onDelete: "cascade" }),
  rulesConfig: jsonb("rules_config").$type<SalaryRule[]>().notNull().default([]),
  isActive: boolean("is_active").default(true).notNull(),
});

export type SalaryRule = {
  type: "fixed" | "hourly" | "per_event" | "percentage";
  amount: number;
  conditions?: { role?: string; activityId?: string };
};

// =========================================================
// RELATIONS
// =========================================================

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(organizationMembers),
  children: many(userRelationships, { relationName: "parent" }),
}));

export const organizationsRelations = relations(organizations, ({ one, many }) => ({
  owner: one(users, { fields: [organizations.ownerId], references: [users.id] }),
  members: many(organizationMembers),
  participantGroups: many(participantGroups),
  activities: many(activities),
  locations: many(locations),
  roles: many(roles),
}));

export const organizationMembersRelations = relations(organizationMembers, ({ one, many }) => ({
  organization: one(organizations, { fields: [organizationMembers.organizationId], references: [organizations.id] }),
  user: one(users, { fields: [organizationMembers.userId], references: [users.id] }),
  role: one(roles, { fields: [organizationMembers.roleId], references: [roles.id] }),
  participantGroupMemberships: many(participantGroupMembers),
  activityAssignments: many(activityAssignments),
  memberLocations: many(memberLocations),
  attendances: many(attendance),
  studentSubscriptions: many(studentSubscriptions),
  salarySettings: many(salarySettings),
}));

export const rolesRelations = relations(roles, ({ one, many }) => ({
  organization: one(organizations, { fields: [roles.organizationId], references: [organizations.id] }),
  members: many(organizationMembers),
}));

export const participantGroupsRelations = relations(participantGroups, ({ one, many }) => ({
  organization: one(organizations, { fields: [participantGroups.organizationId], references: [organizations.id] }),
  members: many(participantGroupMembers),
  assignments: many(activityAssignments),
}));

export const participantGroupMembersRelations = relations(participantGroupMembers, ({ one }) => ({
  participantGroup: one(participantGroups, { fields: [participantGroupMembers.participantGroupId], references: [participantGroups.id] }),
  member: one(organizationMembers, { fields: [participantGroupMembers.memberId], references: [organizationMembers.id] }),
}));

export const activitiesRelations = relations(activities, ({ many, one }) => ({
  organization: one(organizations, { fields: [activities.organizationId], references: [organizations.id] }),
  defaultLocation: one(locations, { fields: [activities.defaultLocationId], references: [locations.id] }),
  assignments: many(activityAssignments),
  events: many(events, { relationName: "activityEvents" }),
}));

export const activityAssignmentsRelations = relations(activityAssignments, ({ one }) => ({
  activity: one(activities, { fields: [activityAssignments.activityId], references: [activities.id] }),
  member: one(organizationMembers, { fields: [activityAssignments.memberId], references: [organizationMembers.id] }),
  participantGroup: one(participantGroups, { fields: [activityAssignments.participantGroupId], references: [participantGroups.id] }),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  organization: one(organizations, { fields: [events.organizationId], references: [organizations.id] }),
  activity: one(activities, { fields: [events.activityId], references: [activities.id], relationName: "activityEvents" }),
  location: one(locations, { fields: [events.locationId], references: [locations.id] }),
  originalEvent: one(events, { fields: [events.originalEventId], references: [events.id] }),
  attendances: many(attendance),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  organization: one(organizations, { fields: [payments.organizationId], references: [organizations.id] }),
  userPayer: one(users, { fields: [payments.userPayerId], references: [users.id] }),
  memberRecipient: one(organizationMembers, { fields: [payments.memberRecipientId], references: [organizationMembers.id] }),
  student: one(organizationMembers, { fields: [payments.studentId], references: [organizationMembers.id] }),
  subscription: one(studentSubscriptions, { fields: [payments.subscriptionId], references: [studentSubscriptions.id] }),
  event: one(events, { fields: [payments.eventId], references: [events.id] }),
  transaction: one(transactions, { fields: [payments.transactionId], references: [transactions.id] }),
  attendance: one(attendance, { fields: [payments.attendanceId], references: [attendance.id] }),
}));

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  organization: one(organizations, { fields: [transactions.organizationId], references: [organizations.id] }),
  payments: many(payments),
}));

export const studentSubscriptionsRelations = relations(studentSubscriptions, ({ one, many }) => ({
  student: one(organizationMembers, { fields: [studentSubscriptions.studentId], references: [organizationMembers.id] }),
  organization: one(organizations, { fields: [studentSubscriptions.organizationId], references: [organizations.id] }),
  payments: many(payments),
}));

export const salarySettingsRelations = relations(salarySettings, ({ one }) => ({
  staff: one(organizationMembers, { fields: [salarySettings.staffId], references: [organizationMembers.id] }),
}));

export const locationsRelations = relations(locations, ({ one, many }) => ({
  organization: one(organizations, { fields: [locations.organizationId], references: [organizations.id] }),
  activities: many(activities),
  events: many(events),
  memberLocations: many(memberLocations),
}));

export const memberLocationsRelations = relations(memberLocations, ({ one }) => ({
  member: one(organizationMembers, { fields: [memberLocations.memberId], references: [organizationMembers.id] }),
  location: one(locations, { fields: [memberLocations.locationId], references: [locations.id] }),
}));

export const userRelationshipsRelations = relations(userRelationships, ({ one }) => ({
  parent: one(users, { fields: [userRelationships.parentId], references: [users.id], relationName: "parent" }),
  child: one(users, { fields: [userRelationships.childId], references: [users.id] }),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  event: one(events, { fields: [attendance.eventId], references: [events.id] }),
  student: one(organizationMembers, { fields: [attendance.studentId], references: [organizationMembers.id] }),
  payment: one(payments, { fields: [attendance.paymentId], references: [payments.id] }),
}));

// =========================================================
// ZOD SCHEMAS (user identifiers & validation)
// =========================================================

/** Логин: 1–255 символов, латиница/цифры/подчёркивание/точка/дефис */
export const loginSchema = z
  .string()
  .min(1, "Логин обязателен")
  .max(255, "Логин не более 255 символов")
  .regex(/^[a-zA-Z0-9_.-]+$/, "Логин: только латиница, цифры, _ . -");

/** Email по стандарту */
export const emailSchema = z
  .string()
  .min(1, "Email обязателен")
  .max(255, "Email не более 255 символов")
  .email("Некорректный email");

/** Телефон: цифры, опционально + в начале, 10–15 цифр (нормализуем к цифрам) */
const phoneDigitsRegex = /^\+?[0-9\s\-()]{10,20}$/;
export const phoneSchema = z
  .string()
  .max(50, "Телефон не более 50 символов")
  .refine(
    (val) => !val || val.trim() === "" || (phoneDigitsRegex.test(val) && val.replace(/\D/g, "").length >= 10),
    "Некорректный номер телефона (минимум 10 цифр)"
  )
  .optional()
  .nullable()
  .or(z.literal("").transform(() => undefined));

/** Идентификатор входа: логин, email или телефон (одно поле для формы входа) */
export const loginIdentifierSchema = z
  .string()
  .min(1, "Введите логин, email или телефон")
  .max(255, "Слишком длинное значение")
  .transform((val) => val.trim());

// =========================================================
// ZOD SCHEMAS (insert)
// =========================================================

export const insertParticipantGroupSchema = createInsertSchema(participantGroups).omit({ id: true, createdAt: true });
export const insertActivitySchema = createInsertSchema(activities).omit({ id: true });
export const insertActivityAssignmentSchema = createInsertSchema(activityAssignments).omit({ id: true, createdAt: true });
export const insertEventSchema = createInsertSchema(events).omit({ id: true, organizationId: true });
export const insertLocationSchema = createInsertSchema(locations).omit({ id: true });
export const insertOrganizationMemberSchema = createInsertSchema(organizationMembers).omit({ id: true, createdAt: true });
export const insertPaymentSchema = createInsertSchema(payments).omit({ id: true, createdAt: true });
export const insertStudentSubscriptionSchema = createInsertSchema(studentSubscriptions).omit({ id: true });
export const insertSalarySettingsSchema = createInsertSchema(salarySettings).omit({ id: true });

export type Activity = typeof activities.$inferSelect;
export type InsertActivity = z.infer<typeof insertActivitySchema>;

export type ParticipantGroup = typeof participantGroups.$inferSelect;
export type InsertParticipantGroup = z.infer<typeof insertParticipantGroupSchema>;

export type ActivityAssignment = typeof activityAssignments.$inferSelect;
export type InsertActivityAssignment = z.infer<typeof insertActivityAssignmentSchema>;

export type Event = typeof events.$inferSelect;
export type InsertEvent = z.infer<typeof insertEventSchema>;

export type Location = typeof locations.$inferSelect;
export type InsertLocation = z.infer<typeof insertLocationSchema>;

export type OrganizationMember = typeof organizationMembers.$inferSelect;
export type InsertOrganizationMember = z.infer<typeof insertOrganizationMemberSchema>;

export type Payment = typeof payments.$inferSelect;
export type InsertPayment = z.infer<typeof insertPaymentSchema>;

export type StudentSubscription = typeof studentSubscriptions.$inferSelect;
export type InsertStudentSubscription = z.infer<typeof insertStudentSubscriptionSchema>;

export type SalarySettings = typeof salarySettings.$inferSelect;
export type InsertSalarySettings = z.infer<typeof insertSalarySettingsSchema>;

export type User = typeof users.$inferSelect;
export type Organization = typeof organizations.$inferSelect;