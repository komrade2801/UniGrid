import { z } from "zod";

export const updateMyNotificationPreferencesDto = z.object({
  email: z.boolean().optional(),
  push: z.boolean().optional(),
  sms: z.boolean().optional(),
  telegram: z.boolean().optional(),
  max: z.boolean().optional(),

  childNotifications: z.record(z.string().uuid(), z.boolean()).optional(),

  classReminders: z.boolean().optional(),
  paymentNotifications: z.boolean().optional(),
  documentNotifications: z.boolean().optional(),
  absenceReminders: z.boolean().optional(),
});

export type UpdateMyNotificationPreferencesDto = z.infer<typeof updateMyNotificationPreferencesDto>;

export const updateMyProfileDto = z.object({
  fullName: z.string().min(1, "Имя обязательно").max(255).optional(),
  email: z.string().email("Некорректный email").max(255).optional().nullable(),
  phone: z.string().max(50).optional().nullable(),
  bio: z.string().optional(),
});

export type UpdateMyProfileDto = z.infer<typeof updateMyProfileDto>;

export const changeMyPasswordDto = z.object({
  currentPassword: z.string().min(1, "Текущий пароль обязателен"),
  newPassword: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
  confirmPassword: z.string().min(1, "Подтверждение пароля обязательно"),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "Пароли не совпадают",
  path: ["confirmPassword"],
});

export type ChangeMyPasswordDto = z.infer<typeof changeMyPasswordDto>;

/** Ключи видимости разделов в навигации (RBAC: скрытие только при наличии права на раздел) */
export const menuVisibilityKeys = [
  "calendar",
  "dashboard",
  "events",
  "cohorts",
  "activities",
  "attendanceHistory",
  "users",
  "locations",
  "notifications",
  "trainerStudents",
  "schedule",
  "organizationSettings",
] as const;

export type MenuVisibilityKey = (typeof menuVisibilityKeys)[number];

export const updateMenuVisibilityDto = z.object({
  calendar: z.boolean().optional(),
  dashboard: z.boolean().optional(),
  events: z.boolean().optional(),
  cohorts: z.boolean().optional(),
  activities: z.boolean().optional(),
  attendanceHistory: z.boolean().optional(),
  users: z.boolean().optional(),
  locations: z.boolean().optional(),
  notifications: z.boolean().optional(),
  trainerStudents: z.boolean().optional(),
  schedule: z.boolean().optional(),
  organizationSettings: z.boolean().optional(),
});

export type UpdateMenuVisibilityDto = z.infer<typeof updateMenuVisibilityDto>;
