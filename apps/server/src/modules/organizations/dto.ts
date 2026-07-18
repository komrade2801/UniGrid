import { z } from "zod";

/**
 * DTO для обновления настроек организации
 */
export const updateOrganizationSettingsDto = z.object({
  name: z.string().min(1, "Название организации обязательно"),
  settings: z.object({
    currency: z.string().optional(),
    timezone: z.string().min(1, "Часовой пояс обязателен"),
    phone: z.string().optional().or(z.literal("")),
    email: z.string().email("Некорректный email").optional().or(z.literal("")).transform(val => val === "" ? undefined : val),
    address: z.string().optional().or(z.literal("")),
    workingHours: z.object({
      start: z.string().regex(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/, "Формат времени: HH:mm").min(1, "Время начала работы обязательно"),
      end: z.string().regex(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/, "Формат времени: HH:mm").min(1, "Время окончания работы обязательно"),
    }),
    menuConfig: z.record(z.string(), z.boolean()).optional(),
    branding: z.object({
      logoUrl: z.string().url().optional().or(z.literal("")),
      primaryColor: z.string().optional(),
    }).optional(),
    notifications: z.object({
      classReminders: z.boolean().optional(),
      classReminderHoursBefore: z.coerce.number().int().min(1).max(12).optional(),
      paymentNotifications: z.boolean().optional(),
      documentNotifications: z.boolean().optional(),
      absenceReminders: z.boolean().optional(),
      weeklyReports: z.boolean().optional(),
    }).optional(),
  }).passthrough().optional(), // passthrough позволяет дополнительные поля в JSONB
});

export type UpdateOrganizationSettingsDto = z.infer<typeof updateOrganizationSettingsDto>;
