import { z } from "zod";

// Схема для параметров запроса отчётов
export const reportsQuerySchema = z.object({
  period: z.enum(["month", "year", "custom"]).default("month").optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  activityId: z.string().uuid("Некорректный ID активности").optional(),
  participantGroupId: z.string().uuid("Некорректный ID когорты").optional(),
  locationId: z.string().uuid("Некорректный ID локации").optional(),
  trainerId: z.string().uuid("Некорректный ID тренера").optional(),
});

export type ReportsQuery = z.infer<typeof reportsQuerySchema>;
