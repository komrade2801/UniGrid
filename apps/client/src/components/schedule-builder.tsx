import { useState, useMemo, useEffect } from "react";
import { RRule } from "rrule";
import { format, addDays } from "date-fns";
import { ru } from "date-fns/locale/ru";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { CalendarIcon, Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { TimeInput } from "@/components/ui/time-input";

export interface DaySlot {
  dayOfWeek: number; // 0-6 (0=понедельник, 6=воскресенье)
  startTime: string; // "19:00"
  durationMinutes: number; // 60
}

export interface ScheduleConfig {
  // Старый формат (для обратной совместимости)
  rrule?: string;
  startTime?: string; // Время начала (например, "19:00") - одно для всех дней
  durationMinutes?: number; // Длительность в минутах - одна для всех дней
  dtstart?: string;
  
  // Новый формат: разные временные слоты для каждого дня недели
  daySlots?: DaySlot[];
  
  activeRange?: {
    from?: string; // ISO date string (дата "С")
    to?: string; // ISO date string (дата "По")
  };
}

interface ScheduleBuilderProps {
  value?: ScheduleConfig;
  onChange: (config: ScheduleConfig | null) => void;
}

const DAYS_OF_WEEK = [
  { value: 0, label: "Понедельник", short: "ПН" },
  { value: 1, label: "Вторник", short: "ВТ" },
  { value: 2, label: "Среда", short: "СР" },
  { value: 3, label: "Четверг", short: "ЧТ" },
  { value: 4, label: "Пятница", short: "ПТ" },
  { value: 5, label: "Суббота", short: "СБ" },
  { value: 6, label: "Воскресенье", short: "ВС" },
];

/**
 * Получить двухбуквенное заглавное сокращение дня недели
 */
function getDayShort(date: Date): string {
  const dayIndex = date.getDay();
  // date-fns использует 0 = воскресенье, но нам нужно 0 = понедельник
  const adjustedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
  return DAYS_OF_WEEK[adjustedIndex]?.short || "";
}

/**
 * Вспомогательная функция для генерации RRULE строки
 */
function generateRRule(
  selectedDays: number[],
  startTime: string,
  activeRangeFrom?: Date,
  activeRangeTo?: Date
): string | null {
  if (selectedDays.length === 0) {
    return null;
  }

  try {
    const [hours, minutes] = startTime.split(":").map(Number);
    
    // Явный DTSTART: комбинация activeRangeFrom (Дата) + startTime (Время)
    const baseDate = activeRangeFrom || new Date();
    const startDateTime = new Date(baseDate);
    startDateTime.setHours(hours, minutes, 0, 0);

    // Если задан activeRange.to, используем его как until
    const until = activeRangeTo ? new Date(activeRangeTo) : null;
    if (until) {
      until.setHours(23, 59, 59, 999); // Конец дня
    }

    const rule = new RRule({
      freq: RRule.WEEKLY,
      byweekday: selectedDays,
      dtstart: startDateTime,
      until: until || undefined,
    });

    return rule.toString();
  } catch (error) {
    console.error("Error generating RRULE:", error);
    return null;
  }
}

/**
 * Вспомогательная функция для создания конфигурации (старый формат)
 */
function createSimpleScheduleConfig(
  selectedDays: number[],
  startTime: string,
  durationMinutes: number,
  activeRangeFrom?: Date,
  activeRangeTo?: Date
): ScheduleConfig | null {
  const rrule = generateRRule(selectedDays, startTime, activeRangeFrom, activeRangeTo);
  
  if (!rrule) {
    return null;
  }

  return {
    rrule,
    startTime,
    durationMinutes,
    activeRange: activeRangeFrom || activeRangeTo ? {
      from: activeRangeFrom?.toISOString(),
      to: activeRangeTo?.toISOString(),
    } : undefined,
  };
}

/**
 * Вспомогательная функция для создания конфигурации с daySlots
 */
function createFlexibleScheduleConfig(
  daySlots: DaySlot[],
  activeRangeFrom?: Date,
  activeRangeTo?: Date
): ScheduleConfig | null {
  if (daySlots.length === 0) {
    return null;
  }

  // Генерируем RRULE для всех дней (используем первое время для dtstart)
  const firstSlot = daySlots[0];
  const selectedDays = daySlots.map(slot => slot.dayOfWeek).sort();
  const rrule = generateRRule(selectedDays, firstSlot.startTime, activeRangeFrom, activeRangeTo);
  
  if (!rrule) {
    return null;
  }

  return {
    rrule,
    daySlots: daySlots.sort((a, b) => a.dayOfWeek - b.dayOfWeek),
    activeRange: activeRangeFrom || activeRangeTo ? {
      from: activeRangeFrom?.toISOString(),
      to: activeRangeTo?.toISOString(),
    } : undefined,
  };
}

/**
 * Вспомогательная функция для проверки валидности времени
 */
function validateTimeRange(
  startTime: string,
  durationMinutes: number
): { isValid: boolean; maxDuration?: number; error?: string } {
  if (!startTime || durationMinutes <= 0) {
    return { isValid: false, error: "Необходимо указать время начала и длительность" };
  }

  const [hours, mins] = startTime.split(":").map(Number);
  const startDate = new Date();
  startDate.setHours(hours, mins, 0, 0);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
  
  const maxEndDate = new Date(startDate);
  maxEndDate.setHours(23, 59, 0, 0);
  
  if (endDate > maxEndDate) {
    const maxDuration = Math.floor((maxEndDate.getTime() - startDate.getTime()) / (60 * 1000));
    return { isValid: false, maxDuration, error: `Событие выходит за пределы суток. Максимальная длительность: ${maxDuration} минут` };
  }

  if (durationMinutes > 1440) {
    return { isValid: false, error: "Максимальная длительность - 24 часа (1440 минут)" };
  }

  return { isValid: true };
}

export function ScheduleBuilder({ value, onChange }: ScheduleBuilderProps) {
  // Определяем режим: простое (false) или гибкое (true) расписание
  const [isFlexibleMode, setIsFlexibleMode] = useState<boolean>(false);
  
  // Состояния для простого режима
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [startTime, setStartTime] = useState<string>("10:00");
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  
  // Состояния для гибкого режима
  const [daySlots, setDaySlots] = useState<DaySlot[]>([]);
  
  // Общие состояния
  const [activeRangeFrom, setActiveRangeFrom] = useState<Date | undefined>(undefined);
  const [activeRangeTo, setActiveRangeTo] = useState<Date | undefined>(undefined);
  const [durationError, setDurationError] = useState<string | null>(null);
  const [activeRangeFromOpen, setActiveRangeFromOpen] = useState(false);
  const [activeRangeToOpen, setActiveRangeToOpen] = useState(false);

  // Синхронизация с props.value при изменении извне
  useEffect(() => {
    if (!value) {
      // Если value стал null, сбрасываем к дефолтам
      setSelectedDays([]);
      setStartTime("10:00");
      setDurationMinutes(60);
      setDaySlots([]);
      setActiveRangeFrom(undefined);
      setActiveRangeTo(undefined);
      setDurationError(null);
      setIsFlexibleMode(false);
      return;
    }

    // Определяем режим: если есть daySlots, используем гибкий режим
    const hasDaySlots = value.daySlots && value.daySlots.length > 0;
    setIsFlexibleMode(hasDaySlots);

    if (hasDaySlots) {
      // Гибкий режим: загружаем daySlots
      setDaySlots(value.daySlots);
      
      // Извлекаем дни недели из daySlots для отображения
      const days = value.daySlots.map(slot => slot.dayOfWeek).sort();
      setSelectedDays(days);
    } else {
      // Простой режим: загружаем старый формат
      // Парсим selectedDays из rrule
      if (value.rrule) {
        try {
          const rule = RRule.fromString(value.rrule);
          const byweekday = (rule as any).options?.byweekday || [];
          setSelectedDays(Array.isArray(byweekday) ? byweekday : [byweekday].filter(Boolean));
        } catch {
          setSelectedDays([]);
        }
      }

      // Устанавливаем startTime
      if (value.startTime) {
        setStartTime(value.startTime);
      } else if (value.rrule) {
        // Для обратной совместимости: пытаемся извлечь из rrule
        try {
          const rule = RRule.fromString(value.rrule);
          const dtstart = (rule as any).options?.dtstart;
          if (dtstart) {
            const date = dtstart instanceof Date ? dtstart : new Date(dtstart);
            const hours = date.getHours().toString().padStart(2, "0");
            const minutes = date.getMinutes().toString().padStart(2, "0");
            setStartTime(`${hours}:${minutes}`);
          }
        } catch {
          // ignore
        }
      }

      // Устанавливаем durationMinutes
      if (value.durationMinutes) {
        setDurationMinutes(value.durationMinutes);
      }
    }

    // Устанавливаем activeRange
    if (value.activeRange?.from) {
      setActiveRangeFrom(new Date(value.activeRange.from));
    }
    if (value.activeRange?.to) {
      setActiveRangeTo(new Date(value.activeRange.to));
    }
  }, [value]);

  // Вычисляем endTime на основе startTime и durationMinutes (для простого режима)
  const endTime = useMemo(() => {
    if (!startTime) return "";
    const [hours, minutes] = startTime.split(":").map(Number);
    const startDate = new Date();
    startDate.setHours(hours, minutes, 0, 0);
    const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
    return `${endDate.getHours().toString().padStart(2, "0")}:${endDate.getMinutes().toString().padStart(2, "0")}`;
  }, [startTime, durationMinutes]);

  // Генерируем RRULE строку для превью
  const rruleString = useMemo(() => {
    if (isFlexibleMode) {
      if (daySlots.length === 0) return null;
      const firstSlot = daySlots[0];
      const days = daySlots.map(slot => slot.dayOfWeek).sort();
      return generateRRule(days, firstSlot.startTime, activeRangeFrom, activeRangeTo);
    } else {
      return generateRRule(selectedDays, startTime, activeRangeFrom, activeRangeTo);
    }
  }, [isFlexibleMode, daySlots, selectedDays, startTime, activeRangeFrom, activeRangeTo]);

  // Превью дат
  const previewDates = useMemo(() => {
    if (!rruleString) return [];

    try {
      const rule = RRule.fromString(rruleString);
      const now = new Date();
      const previewEndDate = activeRangeTo ? new Date(activeRangeTo) : addDays(now, 60);
      const dates = rule.between(now, previewEndDate, true);
      
      // Для гибкого режима нужно показать правильное время для каждого дня
      if (isFlexibleMode && daySlots.length > 0) {
        return dates.slice(0, 10).map(date => {
          const dayIndex = date.getDay();
          const adjustedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
          const slot = daySlots.find(s => s.dayOfWeek === adjustedIndex);
          if (slot) {
            const [hours, minutes] = slot.startTime.split(":").map(Number);
            const newDate = new Date(date);
            newDate.setHours(hours, minutes, 0, 0);
            return newDate;
          }
          return date;
        });
      }
      
      return dates.slice(0, 10);
    } catch {
      return [];
    }
  }, [rruleString, activeRangeTo, isFlexibleMode, daySlots]);

  // Обработчики для простого режима

  const handleDayToggle = (days: string[]) => {
    const newDays = days.map(Number).sort();
    setSelectedDays(newDays);
    
    if (isFlexibleMode) {
      // В гибком режиме обновляем daySlots
      const newSlots = newDays.map(day => {
        const existingSlot = daySlots.find(s => s.dayOfWeek === day);
        return existingSlot || { dayOfWeek: day, startTime: "10:00", durationMinutes: 60 };
      });
      setDaySlots(newSlots);
      const config = createFlexibleScheduleConfig(newSlots, activeRangeFrom, activeRangeTo);
      onChange(config);
    } else {
      // В простом режиме используем старый формат
      const config = createSimpleScheduleConfig(newDays, startTime, durationMinutes, activeRangeFrom, activeRangeTo);
      onChange(config);
    }
  };

  const handleStartTimeChange = (time: string) => {
    setStartTime(time);
    setDurationError(null);
    
    // При изменении startTime проверяем валидность
    const validation = validateTimeRange(time, durationMinutes);
    if (!validation.isValid) {
      if (validation.maxDuration !== undefined) {
        // Автоматически корректируем длительность
        setDurationMinutes(validation.maxDuration);
        setDurationError(validation.error || null);
        // Вызываем onChange с скорректированными данными
        const correctedConfig = createSimpleScheduleConfig(
          selectedDays,
          time,
          validation.maxDuration,
          activeRangeFrom,
          activeRangeTo
        );
        onChange(correctedConfig);
        return;
      } else {
        setDurationError(validation.error || null);
        onChange(null);
        return;
      }
    }
    
    // Вызываем onChange явно
    const config = createSimpleScheduleConfig(selectedDays, time, durationMinutes, activeRangeFrom, activeRangeTo);
    onChange(config);
  };

  const handleEndTimeChange = (time: string) => {
    setDurationError(null);
    
    if (!startTime || !time) {
      onChange(null);
      return;
    }

    const [startHours, startMinutes] = startTime.split(":").map(Number);
    const [endHours, endMinutes] = time.split(":").map(Number);
    const startDate = new Date();
    startDate.setHours(startHours, startMinutes, 0, 0);
    const endDate = new Date();
    endDate.setHours(endHours, endMinutes, 0, 0);
    
    // НЕ допускаем переход через 00:00
    if (endDate < startDate) {
      setDurationError("Время окончания не может быть раньше времени начала в пределах суток");
      onChange(null);
      return;
    }
    
    const diffMinutes = Math.round((endDate.getTime() - startDate.getTime()) / (60 * 1000));
    
    if (diffMinutes <= 0) {
      setDurationError("Время окончания должно быть позже времени начала");
      onChange(null);
      return;
    }

    if (diffMinutes > 1440) {
      setDurationError("Максимальная длительность - 24 часа (1440 минут)");
      onChange(null);
      return;
    }

    // Обновляем durationMinutes
    setDurationMinutes(diffMinutes);
    
    // Проверяем валидность после обновления
    const validation = validateTimeRange(startTime, diffMinutes);
    if (!validation.isValid) {
      setDurationError(validation.error || null);
      onChange(null);
      return;
    }
    
    // Вызываем onChange явно
    const config = createSimpleScheduleConfig(selectedDays, startTime, diffMinutes, activeRangeFrom, activeRangeTo);
    onChange(config);
  };

  const handleDurationChange = (minutes: number) => {
    setDurationError(null);
    
    if (minutes <= 0) {
      onChange(null);
      return;
    }

    if (minutes > 1440) {
      setDurationError("Максимальная длительность - 24 часа (1440 минут)");
      onChange(null);
      return;
    }

    // Проверяем валидность
    const validation = validateTimeRange(startTime, minutes);
    if (!validation.isValid) {
      if (validation.maxDuration !== undefined) {
        // Автоматически корректируем длительность
        setDurationMinutes(validation.maxDuration);
        setDurationError(validation.error || null);
        // Вызываем onChange с скорректированными данными
        const correctedConfig = createSimpleScheduleConfig(
          selectedDays,
          startTime,
          validation.maxDuration,
          activeRangeFrom,
          activeRangeTo
        );
        onChange(correctedConfig);
        return;
      } else {
        setDurationError(validation.error || null);
        onChange(null);
        return;
      }
    }
    
    // Обновляем durationMinutes
    setDurationMinutes(minutes);
    
    // Вызываем onChange явно
    const config = createSimpleScheduleConfig(selectedDays, startTime, minutes, activeRangeFrom, activeRangeTo);
    onChange(config);
  };

  // Обработчики для гибкого режима

  const handleSlotTimeChange = (dayOfWeek: number, startTime: string) => {
    const updatedSlots = daySlots.map(slot => 
      slot.dayOfWeek === dayOfWeek 
        ? { ...slot, startTime }
        : slot
    );
    setDaySlots(updatedSlots);
    
    // Проверяем валидность
    const slot = updatedSlots.find(s => s.dayOfWeek === dayOfWeek);
    if (slot) {
      const validation = validateTimeRange(startTime, slot.durationMinutes);
      if (!validation.isValid) {
        setDurationError(validation.error || null);
        onChange(null);
        return;
      }
    }
    
    setDurationError(null);
    const config = createFlexibleScheduleConfig(updatedSlots, activeRangeFrom, activeRangeTo);
    onChange(config);
  };

  const handleSlotDurationChange = (dayOfWeek: number, durationMinutes: number) => {
    if (durationMinutes <= 0 || durationMinutes > 1440) {
      setDurationError("Длительность должна быть от 1 до 1440 минут");
      onChange(null);
      return;
    }

    const updatedSlots = daySlots.map(slot => 
      slot.dayOfWeek === dayOfWeek 
        ? { ...slot, durationMinutes }
        : slot
    );
    setDaySlots(updatedSlots);
    
    // Проверяем валидность
    const slot = updatedSlots.find(s => s.dayOfWeek === dayOfWeek);
    if (slot) {
      const validation = validateTimeRange(slot.startTime, durationMinutes);
      if (!validation.isValid) {
        setDurationError(validation.error || null);
        onChange(null);
        return;
      }
    }
    
    setDurationError(null);
    const config = createFlexibleScheduleConfig(updatedSlots, activeRangeFrom, activeRangeTo);
    onChange(config);
  };

  const handleSlotEndTimeChange = (dayOfWeek: number, endTime: string) => {
    const slot = daySlots.find(s => s.dayOfWeek === dayOfWeek);
    if (!slot) return;

    const [startHours, startMinutes] = slot.startTime.split(":").map(Number);
    const [endHours, endMinutes] = endTime.split(":").map(Number);
    const startDate = new Date();
    startDate.setHours(startHours, startMinutes, 0, 0);
    const endDate = new Date();
    endDate.setHours(endHours, endMinutes, 0, 0);
    
    if (endDate < startDate) {
      setDurationError("Время окончания не может быть раньше времени начала");
      onChange(null);
      return;
    }
    
    const diffMinutes = Math.round((endDate.getTime() - startDate.getTime()) / (60 * 1000));
    
    if (diffMinutes <= 0 || diffMinutes > 1440) {
      setDurationError("Некорректная длительность");
      onChange(null);
      return;
    }

    handleSlotDurationChange(dayOfWeek, diffMinutes);
  };

  const handleRemoveSlot = (dayOfWeek: number) => {
    const updatedSlots = daySlots.filter(slot => slot.dayOfWeek !== dayOfWeek);
    setDaySlots(updatedSlots);
    setSelectedDays(selectedDays.filter(d => d !== dayOfWeek));
    
    if (updatedSlots.length === 0) {
      onChange(null);
    } else {
      const config = createFlexibleScheduleConfig(updatedSlots, activeRangeFrom, activeRangeTo);
      onChange(config);
    }
  };

  // Обработчики для переключения режима

  const handleModeToggle = (flexible: boolean) => {
    setIsFlexibleMode(flexible);
    
    if (flexible) {
      // Переключаемся на гибкий режим: создаем daySlots из текущих selectedDays
      const newSlots = selectedDays.map(day => ({
        dayOfWeek: day,
        startTime: startTime,
        durationMinutes: durationMinutes,
      }));
      setDaySlots(newSlots);
      const config = createFlexibleScheduleConfig(newSlots, activeRangeFrom, activeRangeTo);
      onChange(config);
    } else {
      // Переключаемся на простой режим: используем первое время из daySlots
      if (daySlots.length > 0) {
        const firstSlot = daySlots[0];
        setStartTime(firstSlot.startTime);
        setDurationMinutes(firstSlot.durationMinutes);
        const config = createSimpleScheduleConfig(selectedDays, firstSlot.startTime, firstSlot.durationMinutes, activeRangeFrom, activeRangeTo);
        onChange(config);
      }
    }
  };

  // Общие обработчики

  const handleActiveRangeFromChange = (date: Date | undefined) => {
    setActiveRangeFrom(date);
    setActiveRangeFromOpen(false);
    
    if (isFlexibleMode) {
      const config = createFlexibleScheduleConfig(daySlots, date, activeRangeTo);
      onChange(config);
    } else {
      const config = createSimpleScheduleConfig(selectedDays, startTime, durationMinutes, date, activeRangeTo);
      onChange(config);
    }
  };

  const handleActiveRangeToChange = (date: Date | undefined) => {
    setActiveRangeTo(date);
    setActiveRangeToOpen(false);
    
    if (isFlexibleMode) {
      const config = createFlexibleScheduleConfig(daySlots, activeRangeFrom, date);
      onChange(config);
    } else {
      const config = createSimpleScheduleConfig(selectedDays, startTime, durationMinutes, activeRangeFrom, date);
      onChange(config);
    }
  };

  const handleClearActiveRange = () => {
    setActiveRangeFrom(undefined);
    setActiveRangeTo(undefined);
    
    if (isFlexibleMode) {
      const config = createFlexibleScheduleConfig(daySlots, undefined, undefined);
      onChange(config);
    } else {
      const config = createSimpleScheduleConfig(selectedDays, startTime, durationMinutes, undefined, undefined);
      onChange(config);
    }
  };

  // Вычисляем endTime для слота
  const getSlotEndTime = (slot: DaySlot): string => {
    const [hours, minutes] = slot.startTime.split(":").map(Number);
    const startDate = new Date();
    startDate.setHours(hours, minutes, 0, 0);
    const endDate = new Date(startDate.getTime() + slot.durationMinutes * 60 * 1000);
    return `${endDate.getHours().toString().padStart(2, "0")}:${endDate.getMinutes().toString().padStart(2, "0")}`;
  };

  return (
    <div className="space-y-4">
      {/* Переключатель режима */}
      <div className="flex items-center justify-between p-3 border rounded-lg bg-muted/50">
        <div className="space-y-0.5">
          <Label className="text-base">Режим расписания</Label>
          <p className="text-xs text-muted-foreground">
            {isFlexibleMode 
              ? "Разные временные слоты для каждого дня недели"
              : "Одно время для всех выбранных дней"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("text-sm", !isFlexibleMode && "font-medium")}>Простое</span>
          <Switch
            checked={isFlexibleMode}
            onCheckedChange={handleModeToggle}
          />
          <span className={cn("text-sm", isFlexibleMode && "font-medium")}>Гибкое</span>
        </div>
      </div>

      {/* Дни недели */}
      <div className="space-y-2">
        <Label>Дни недели</Label>
        <ToggleGroup
          type="multiple"
          value={selectedDays.map(String)}
          onValueChange={handleDayToggle}
          className="flex flex-wrap gap-2"
        >
          {DAYS_OF_WEEK.map((day) => (
            <ToggleGroupItem
              key={day.value}
              value={String(day.value)}
              aria-label={day.label}
              className="min-w-[3rem]"
            >
              {day.short}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {selectedDays.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Выберите хотя бы один день недели
          </p>
        )}
      </div>

      <Separator />

      {/* Простой режим */}
      {!isFlexibleMode && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Время начала</Label>
              <TimeInput
                value={startTime}
                onChange={handleStartTimeChange}
                placeholder="09:00"
              />
            </div>

            <div className="space-y-2">
              <Label>Время конца</Label>
              <TimeInput
                value={endTime}
                onChange={handleEndTimeChange}
                placeholder="10:00"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Длительность мин.</Label>
            <Input
              type="number"
              min="15"
              max="1440"
              step="15"
              value={durationMinutes}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (value > 1440) {
                  setDurationError("Максимальная длительность - 24 часа (1440 минут)");
                  onChange(null);
                  return;
                }
                handleDurationChange(value);
              }}
            />
            {durationError && (
              <p className="text-sm text-destructive">{durationError}</p>
            )}
          </div>
        </>
      )}

      {/* Гибкий режим */}
      {isFlexibleMode && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Временные слоты для каждого дня</Label>
            <p className="text-xs text-muted-foreground">
              Настройте время и длительность для каждого выбранного дня недели
            </p>
          </div>
          
          {daySlots.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Выберите дни недели выше, чтобы настроить временные слоты
            </p>
          ) : (
            <div className="space-y-3">
              {daySlots
                .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
                .map((slot) => {
                  const dayInfo = DAYS_OF_WEEK.find(d => d.value === slot.dayOfWeek);
                  const slotEndTime = getSlotEndTime(slot);
                  
                  return (
                    <Card key={slot.dayOfWeek} className="p-4">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-medium">
                            {dayInfo?.short}
                          </Badge>
                          <span className="text-sm font-medium">{dayInfo?.label}</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveSlot(slot.dayOfWeek)}
                          className="h-8 w-8 p-0"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label className="text-xs">Время начала</Label>
                          <TimeInput
                            value={slot.startTime}
                            onChange={(time) => handleSlotTimeChange(slot.dayOfWeek, time)}
                            placeholder="09:00"
                          />
                        </div>
                        
                        <div className="space-y-2">
                          <Label className="text-xs">Время конца</Label>
                          <TimeInput
                            value={slotEndTime}
                            onChange={(time) => handleSlotEndTimeChange(slot.dayOfWeek, time)}
                            placeholder="10:00"
                          />
                        </div>
                      </div>
                      
                      <div className="space-y-2 mt-3">
                        <Label className="text-xs">Длительность (мин.)</Label>
                        <Input
                          type="number"
                          min="15"
                          max="1440"
                          step="15"
                          value={slot.durationMinutes}
                          onChange={(e) => {
                            const value = Number(e.target.value);
                            if (value > 1440) {
                              setDurationError("Максимальная длительность - 24 часа (1440 минут)");
                              onChange(null);
                              return;
                            }
                            handleSlotDurationChange(slot.dayOfWeek, value);
                          }}
                        />
                      </div>
                    </Card>
                  );
                })}
            </div>
          )}
          
          {durationError && (
            <p className="text-sm text-destructive">{durationError}</p>
          )}
        </div>
      )}

      <Separator />

      {/* Период действия */}
      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Период действия</Label>
          <p className="text-xs text-muted-foreground">
            Если не указано, расписание действует бессрочно
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Дата начала</Label>
            <Popover open={activeRangeFromOpen} onOpenChange={setActiveRangeFromOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !activeRangeFrom && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {activeRangeFrom ? format(activeRangeFrom, "PPP", { locale: ru }) : "Выберите дату"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={activeRangeFrom}
                  onSelect={handleActiveRangeFromChange}
                  initialFocus
                  locale={ru}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-2">
            <Label>Дата окончания</Label>
            <Popover open={activeRangeToOpen} onOpenChange={setActiveRangeToOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !activeRangeTo && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {activeRangeTo ? format(activeRangeTo, "PPP", { locale: ru }) : "Выберите дату"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={activeRangeTo}
                  onSelect={handleActiveRangeToChange}
                  initialFocus
                  locale={ru}
                  disabled={(date) => activeRangeFrom ? date < activeRangeFrom : false}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>
        {(activeRangeFrom || activeRangeTo) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClearActiveRange}
            className="text-xs"
          >
            Очистить период действия
          </Button>
        )}
      </div>

      {/* Превью расписания */}
      {rruleString && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Превью расписания</CardTitle>
            <CardDescription className="text-xs">
              Ближайшие 10 дат на основе настроек
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[200px] px-6">
              <div className="space-y-1 py-4">
                {previewDates.length > 0 ? (
                  previewDates.map((date, idx) => {
                    const dayIndex = date.getDay();
                    const adjustedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
                    const slot = isFlexibleMode ? daySlots.find(s => s.dayOfWeek === adjustedIndex) : null;
                    const displayTime = slot ? slot.startTime : (isFlexibleMode ? "" : startTime);
                    
                    return (
                      <div key={idx} className="flex items-center gap-2 text-sm">
                        <Badge variant="outline">
                          {getDayShort(date)}
                        </Badge>
                        <span>
                          {format(date, "d MMMM yyyy", { locale: ru })}
                          {displayTime && (
                            <span className="ml-2 text-muted-foreground">
                              <Clock className="inline h-3 w-3 mr-1" />
                              {displayTime}
                              {slot && ` (${slot.durationMinutes} мин.)`}
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Не удалось сгенерировать даты
                  </p>
                )}
                {previewDates.length === 10 && (
                  <p className="text-xs text-muted-foreground mt-2">
                    ... и далее по расписанию
                  </p>
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
