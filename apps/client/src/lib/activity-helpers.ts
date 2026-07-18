import type { ActivityItem } from "@/hooks/use-activities";
import { RRule } from "rrule";

/**
 * Получить название тренировки (name)
 */
export function getActivityTitle(activity: ActivityItem): string {
  return activity.name || "";
}

/**
 * Получить описание тренировки
 */
export function getActivityDescription(activity: ActivityItem): string {
  return (activity.materials as any)?.syllabus || (activity.materials as any)?.description || "";
}

/**
 * Нормализовать расписание тренировки
 * Поддерживает старый формат (slots, dayOfWeek) и новый формат (RRULE)
 */
export function getActivitySchedule(activity: ActivityItem): {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  recurring: boolean;
} | null {
  const config = activity.scheduleConfig as any;
  if (!config) return null;

  // Новый формат: RRULE
  if (config.rrule) {
    try {
      const rule = RRule.fromString(config.rrule);
      const durationMinutes = config.durationMinutes || 60;
      
      // Получаем первую дату из правила
      const dates = rule.between(new Date(), new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), true);
      if (dates.length === 0) return null;
      
      const firstDate = dates[0];
      const endDate = new Date(firstDate.getTime() + durationMinutes * 60 * 1000);
      
      return {
        dayOfWeek: firstDate.getDay(),
        startTime: `${firstDate.getHours().toString().padStart(2, "0")}:${firstDate.getMinutes().toString().padStart(2, "0")}`,
        endTime: `${endDate.getHours().toString().padStart(2, "0")}:${endDate.getMinutes().toString().padStart(2, "0")}`,
        recurring: true,
      };
    } catch (error) {
      console.error("Error parsing RRULE:", error);
      return null;
    }
  }

  // Новая структура: slots[]
  if (config.slots && config.slots.length > 0) {
    const slot = config.slots[0];
    return {
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      recurring: true, // По умолчанию для slots
    };
  }

  // Старая структура: прямой объект
  if (config.dayOfWeek !== undefined && config.startTime && config.endTime) {
    return {
      dayOfWeek: config.dayOfWeek,
      startTime: config.startTime,
      endTime: config.endTime,
      recurring: config.recurring ?? true,
    };
  }

  return null;
}

/**
 * Получить все слоты расписания (для тренировок с несколькими временными слотами)
 * Поддерживает старый формат и новый формат (RRULE)
 */
export function getActivityScheduleSlots(activity: ActivityItem): Array<{
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}> {
  const config = activity.scheduleConfig as any;
  if (!config) return [];

  // Новый формат: RRULE
  if (config.rrule) {
    try {
      const rule = RRule.fromString(config.rrule);
      const durationMinutes = config.durationMinutes || 60;
      
      // Получаем ближайшие даты из правила
      const dates = rule.between(new Date(), new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), true);
      
      return dates.map(date => {
        const endDate = new Date(date.getTime() + durationMinutes * 60 * 1000);
        return {
          dayOfWeek: date.getDay(),
          startTime: `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`,
          endTime: `${endDate.getHours().toString().padStart(2, "0")}:${endDate.getMinutes().toString().padStart(2, "0")}`,
        };
      });
    } catch (error) {
      console.error("Error parsing RRULE:", error);
      return [];
    }
  }

  // Новая структура: slots[]
  if (config.slots && config.slots.length > 0) {
    return config.slots;
  }

  // Старая структура: один слот
  if (config.dayOfWeek !== undefined && config.startTime && config.endTime) {
    return [{
      dayOfWeek: config.dayOfWeek,
      startTime: config.startTime,
      endTime: config.endTime,
    }];
  }

  return [];
}

/**
 * Получить уникальные временные слоты из расписания Activity
 * Для RRULE извлекает дни недели и время, убирая дубликаты
 * Используется для отображения расписания шаблона при создании разового занятия
 */
export function getActivityUniqueScheduleSlots(activity: ActivityItem): Array<{
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}> {
  const config = activity.scheduleConfig as any;
  if (!config) return [];

  // Новый формат: RRULE
  if (config.rrule) {
    try {
      const rule = RRule.fromString(config.rrule);
      const durationMinutes = config.durationMinutes || 60;
      const startTime = config.startTime || "10:00";
      
      // Извлекаем дни недели из RRULE
      const byweekday = (rule as any).options?.byweekday;
      if (!byweekday || (Array.isArray(byweekday) && byweekday.length === 0)) {
        return [];
      }
      
      const days = Array.isArray(byweekday) ? byweekday : [byweekday];
      
      // Вычисляем endTime из startTime и durationMinutes
      const [hours, minutes] = startTime.split(":").map(Number);
      const startDate = new Date();
      startDate.setHours(hours, minutes, 0, 0);
      const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
      const endTimeStr = `${endDate.getHours().toString().padStart(2, "0")}:${endDate.getMinutes().toString().padStart(2, "0")}`;
      
      // Создаем уникальные слоты (убираем дубликаты по dayOfWeek + startTime)
      const uniqueSlots = new Map<string, { dayOfWeek: number; startTime: string; endTime: string }>();
      
      days.forEach((day: any) => {
        // byweekday может быть числом или объектом RRule.weekday
        const dayIndex = typeof day === 'number' ? day : (day?.weekday ?? day);
        if (typeof dayIndex !== 'number' || dayIndex < 0 || dayIndex > 6) {
          return; // Пропускаем некорректные значения
        }
        
        const key = `${dayIndex}-${startTime}`;
        if (!uniqueSlots.has(key)) {
          uniqueSlots.set(key, {
            dayOfWeek: dayIndex,
            startTime: startTime,
            endTime: endTimeStr,
          });
        }
      });
      
      return Array.from(uniqueSlots.values()).sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    } catch (error) {
      console.error("Error parsing RRULE:", error);
      return [];
    }
  }

  // Для остальных форматов используем существующую логику getActivityScheduleSlots
  // но убираем дубликаты
  const slots = getActivityScheduleSlots(activity);
  const uniqueSlots = new Map<string, { dayOfWeek: number; startTime: string; endTime: string }>();
  
  slots.forEach(slot => {
    const key = `${slot.dayOfWeek}-${slot.startTime}-${slot.endTime}`;
    if (!uniqueSlots.has(key)) {
      uniqueSlots.set(key, slot);
    }
  });
  
  return Array.from(uniqueSlots.values()).sort((a, b) => {
    if (a.dayOfWeek !== b.dayOfWeek) {
      return a.dayOfWeek - b.dayOfWeek;
    }
    return a.startTime.localeCompare(b.startTime);
  });
}

/**
 * Проверить, является ли расписание повторяющимся (на основе RRULE)
 */
export function isActivityRecurring(activity: ActivityItem): boolean {
  const config = activity.scheduleConfig as any;
  if (!config) return false;
  
  // Если есть RRULE, значит повторяющееся
  if (config.rrule) {
    return true;
  }
  
  // Старый формат
  return config.recurring === true || (config.slots && config.slots.length > 0);
}

/**
 * Получить цвет тренировки
 */
export function getActivityColor(activity: ActivityItem): string {
  return (activity.materials as any)?.color || "#3b82f6";
}

/**
 * Получить локацию тренировки (название по ID)
 * @param activity - тренировка
 * @param locations - массив всех локаций
 */
export function getActivityLocation(
  activity: ActivityItem,
  locations: Array<{ id: string; name: string }> = []
): string | null {
  if (!activity.defaultLocationId) return null;
  const location = locations.find(loc => loc.id === activity.defaultLocationId);
  return location?.name || null;
}

/**
 * Получить настройки оплаты
 */
export function getActivityPricing(activity: ActivityItem): {
  paymentType: "monthly_subscription" | "class_package" | "deposit";
  monthlyPrice?: number;
  classPackageCount?: number;
  classPackagePrice?: number;
  depositPricePerClass?: number;
} | null {
  return (activity.materials as any)?.pricing || null;
}

/**
 * Получить настройки скидок
 */
export function getActivityDiscount(activity: ActivityItem): {
  enabled: boolean;
  type: "percentage" | "fixed";
  value: number;
  description?: string;
} | null {
  return (activity.materials as any)?.discount || null;
}

/**
 * Получить настройки пробных событий
 */
export function getActivityTrialSettings(activity: ActivityItem): {
  enabled: boolean;
  isFree: boolean;
  discountPercentage?: number;
} | null {
  return (activity.materials as any)?.trialSettings || null;
}

