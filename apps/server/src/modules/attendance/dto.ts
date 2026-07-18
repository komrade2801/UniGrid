import { z } from "zod";

// Статусы посещаемости (v6.3)
export const attendanceStatusSchema = z.enum(["booked", "present", "absent", "warned", "late"]);

// Схема для одной записи посещаемости
export const attendanceRecordSchema = z.object({
  studentId: z.string().uuid("Некорректный ID студента"),
  status: attendanceStatusSchema,
});

// Схема для массового сохранения посещаемости
export const bulkAttendanceDto = z.object({
  records: z.array(attendanceRecordSchema).min(1, "Необходимо указать хотя бы одну запись"),
  notes: z.string().optional(), // Примечания к занятию (сохраняются в event.notes)
});

// Схема для обновления одной записи посещаемости
export const updateAttendanceDto = z.object({
  status: attendanceStatusSchema,
  paymentId: z.string().uuid("Некорректный ID платежа").optional(),
});

// Репорт от ученика/родителя (болезнь/опоздание/предупреждение)
export const attendanceReportDto = z.object({
  type: z.enum(["illness", "late", "absence_warning"]),
  comment: z.string().max(1000).optional(),
});

// Схема для фильтрации истории посещаемости
export const attendanceHistoryQuerySchema = z.object({
  eventId: z.string().uuid("Некорректный ID события").optional(),
  studentId: z.string().uuid("Некорректный ID студента").optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: attendanceStatusSchema.optional(),
  activityId: z.string().uuid("Некорректный ID активности").optional(),
  participantGroupId: z.string().uuid("Некорректный ID когорты").optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(100).optional(),
  offset: z.coerce.number().int().min(0).default(0).optional(),
});

export type BulkAttendanceDto = z.infer<typeof bulkAttendanceDto>;
export type UpdateAttendanceDto = z.infer<typeof updateAttendanceDto>;
export type AttendanceReportDto = z.infer<typeof attendanceReportDto>;
export type AttendanceHistoryQuery = z.infer<typeof attendanceHistoryQuerySchema>;
export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;
