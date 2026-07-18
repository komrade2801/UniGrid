import { z } from "zod";

export const sendNotificationDto = z.object({
  recipient: z.enum(["all", "students", "parents", "trainers", "admins"]),
  groupIds: z.array(z.string().uuid()).optional(),
  message: z.string().trim().min(1, "Сообщение не может быть пустым"),
});

export type SendNotificationDto = z.infer<typeof sendNotificationDto>;

export const notificationsHistoryQueryDto = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(20).optional(),
  offset: z.coerce.number().int().min(0).default(0).optional(),
});

export type NotificationsHistoryQueryDto = z.infer<typeof notificationsHistoryQueryDto>;

export const updateNotificationsSettingsDto = z.object({
  classReminders: z.boolean().optional(),
  classReminderHoursBefore: z.coerce.number().int().min(1).max(12).optional(),
  paymentNotifications: z.boolean().optional(),
  documentNotifications: z.boolean().optional(),
  absenceReminders: z.boolean().optional(),
  weeklyReports: z.boolean().optional(),
});

export type UpdateNotificationsSettingsDto = z.infer<typeof updateNotificationsSettingsDto>;


