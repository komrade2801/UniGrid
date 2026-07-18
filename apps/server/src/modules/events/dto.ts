import { z } from "zod";

// Схема для EventStaff (соответствует типу из schema.ts)
const eventStaffSchema = z.object({
  memberId: z.string().uuid(),
  role: z.enum(["head_coach", "assistant", "substitute"]), // Строгая типизация
  customRate: z.number().optional(),
  isAutoAssigned: z.boolean().optional(), // НОВОЕ
});

// Базовая схема события (без refine, чтобы можно было использовать .partial())
// Явно определяем схему, чтобы избежать проблем с .pick() и .partial()
// Мы исключаем organizationId, так как он берется из контекста авторизации
// Note: participantGroupId is not a direct field on events - events are linked through activities
const baseEventDto = z.object({
  // Обязательные поля
  locationId: z.string().uuid("Некорректный ID локации"),
  title: z.string().min(1, "Название обязательно"),
  startTime: z.coerce.date({ message: "Некорректная дата начала" }), // Автоматически преобразует ISO строку в Date
  endTime: z.coerce.date({ message: "Некорректная дата окончания" }),
  status: z.enum(["scheduled", "completed", "canceled"]).default("scheduled"),
  
  // Опциональные поля
  activityId: z.string().uuid("Некорректный ID активности").optional(),
  originalEventId: z.string().uuid("Некорректный ID исходного события").optional(),
  eventStaff: z.array(eventStaffSchema).optional(),
  materials: z.any().optional(), // JSONB может быть любым объектом
  notes: z.string().optional(),
  studentIds: z.array(z.string().uuid("Некорректный ID студента")).optional(), // Список учеников для автоматической записи
});

// Схема для создания события с валидацией дат
export const createEventDto = baseEventDto.refine(
  (data) => data.endTime > data.startTime,
  {
    message: "Дата окончания должна быть позже даты начала",
    path: ["endTime"],
  }
);

// Схема для обновления события (все поля опциональны)
export const updateEventDto = baseEventDto.partial();

export type CreateEventDto = z.infer<typeof createEventDto>;
export type UpdateEventDto = z.infer<typeof updateEventDto>;
