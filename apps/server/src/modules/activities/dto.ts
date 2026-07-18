import { z } from "zod";
import { insertActivitySchema } from "@shared/schema";

// Схема для временного слота дня недели
const daySlotSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6), // 0-6 (0=понедельник, 6=воскресенье)
  startTime: z.string().regex(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/), // Время начала (например, "19:00")
  durationMinutes: z.number().int().positive().max(1440), // Длительность в минутах (максимум 24 часа)
});

// Схема для scheduleConfig с поддержкой RRULE и daySlots
const scheduleConfigSchema = z.object({
  // Старый формат (для обратной совместимости)
  rrule: z.string().optional(), // RRULE строка (например, "FREQ=WEEKLY;BYDAY=MO,WE")
  startTime: z.string().regex(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/).optional(), // Время начала (например, "19:00") - одно для всех дней
  durationMinutes: z.number().int().positive().max(1440).optional(), // Длительность в минутах (максимум 24 часа) - одна для всех дней
  dtstart: z.string().optional(), // ISO date string для начала действия расписания
  
  // Новый формат: разные временные слоты для каждого дня недели
  daySlots: z.array(daySlotSchema).optional(),
  
  activeRange: z.object({
    from: z.string().optional(), // ISO date string (дата "С")
    to: z.string().optional(), // ISO date string (дата "По")
  }).optional(), // Период действия расписания
  
  // Старые форматы для обратной совместимости
  slots: z.array(z.object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string(),
    endTime: z.string(),
  })).optional(),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  endTime: z.string().optional(),
  recurring: z.boolean().optional(),
}).passthrough().refine((data) => {
  // Если задан daySlots, то rrule должен быть сгенерирован автоматически (не проверяем его наличие)
  // Если задан rrule без daySlots, то startTime и durationMinutes обязательны (старый формат)
  if (data.rrule && !data.daySlots) {
    return !!(data.startTime && data.durationMinutes);
  }
  return true;
}, {
  message: "При наличии rrule (без daySlots) необходимо указать startTime и durationMinutes",
  path: ["scheduleConfig"],
}).refine((data) => {
  // Проверка для старого формата: событие не должно выходить за пределы суток
  if (data.startTime && data.durationMinutes && !data.daySlots) {
    const [hours, minutes] = data.startTime.split(":").map(Number);
    const startMinutes = hours * 60 + minutes;
    const endMinutes = startMinutes + data.durationMinutes;
    
    // Максимум 1440 минут в сутках (24 часа)
    if (endMinutes > 1440) {
      return false;
    }
  }
  return true;
}, {
  message: "Событие не должно выходить за пределы суток (максимум до 23:59)",
  path: ["scheduleConfig", "durationMinutes"],
}).refine((data) => {
  // Проверка для нового формата: каждый слот не должен выходить за пределы суток
  if (data.daySlots && data.daySlots.length > 0) {
    for (const slot of data.daySlots) {
      const [hours, minutes] = slot.startTime.split(":").map(Number);
      const startMinutes = hours * 60 + minutes;
      const endMinutes = startMinutes + slot.durationMinutes;
      
      // Максимум 1440 минут в сутках (24 часа)
      if (endMinutes > 1440) {
        return false;
      }
    }
  }
  return true;
}, {
  message: "Временные слоты не должны выходить за пределы суток (максимум до 23:59)",
  path: ["scheduleConfig", "daySlots"],
});

// Схема для materials (метаданные секции)
const materialsSchema = z.object({
  description: z.string().optional(), // Описание секции
  color: z.string()
    .refine((val) => {
      // Если пустая строка или не указано - валидно (опциональное поле)
      if (!val || val.trim() === "") {
        return true;
      }
      // Если указано - проверяем формат #RRGGBB
      return /^#[0-9A-Fa-f]{6}$/.test(val);
    }, {
      message: "Цвет должен быть в формате #RRGGBB (например, #6366f1)",
    })
    .optional(), // Цвет в формате hex (#RRGGBB)
  // Финансы (для будущего использования)
  dropInPrice: z.number().positive().optional(), // Цена разового посещения
  subscriptionTypes: z.array(z.string()).optional(), // Доступные типы абонементов
  // Метаданные
  ageRange: z.object({
    min: z.number().int().min(0).optional(),
    max: z.number().int().min(0).optional(),
  }).optional(), // Возрастной ценз
}).passthrough(); // passthrough для поддержки других полей

// Базовая схема: локация обязательна всегда
const baseActivityDto = z.object({
  name: z.string().min(1).max(255),
  defaultLocationId: z.string().uuid("Локация обязательна"),
  scheduleConfig: scheduleConfigSchema.optional(),
  materials: materialsSchema.optional(),
  isArchived: z.boolean().optional().default(false),
});

// Схема для создания
export const createActivityDto = baseActivityDto;

// Для updateActivityDto используем partial, но локация остается обязательной при обновлении
// (если не указана явно, используется существующая из БД)
export const updateActivityDto = baseActivityDto.partial();
