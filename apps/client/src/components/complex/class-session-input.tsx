import * as React from "react";
import { format, parse, isValid } from "date-fns";
import { ru } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { DateSegment } from "@/components/ui/date-segment";
import { TimeInput } from "@/components/ui/time-input";
import { CalendarIcon, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ClassSessionValue {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
}

interface ClassSessionInputProps {
  value?: ClassSessionValue;
  onChange: (value: ClassSessionValue) => void;
  disabled?: boolean;
  className?: string;
}

export function ClassSessionInput({
  value,
  onChange,
  disabled,
  className,
}: ClassSessionInputProps) {
  // Сегменты даты
  const [day, setDay] = React.useState("");
  const [month, setMonth] = React.useState("");
  const [year, setYear] = React.useState("");

  // Время начала и конца (в формате HH:MM)
  const [startTime, setStartTime] = React.useState("");
  const [endTime, setEndTime] = React.useState("");

  const [calendarOpen, setCalendarOpen] = React.useState(false);

  // Refs для сегментов даты
  const dayRef = React.useRef<HTMLInputElement>(null);
  const monthRef = React.useRef<HTMLInputElement>(null);
  const yearRef = React.useRef<HTMLInputElement>(null);

  // Используем ref для отслеживания текущего значения, которое мы отправили наружу
  const lastEmittedValueRef = React.useRef<ClassSessionValue | undefined>(value);
  const isInternalUpdateRef = React.useRef(false);
  const isInitializedRef = React.useRef(false);

  // Инициализация из value только при первом рендере или явном изменении извне
  React.useEffect(() => {
    // Если это внутреннее обновление (мы сами вызвали onChange), игнорируем
    if (isInternalUpdateRef.current) {
      isInternalUpdateRef.current = false;
      return;
    }

    // Проверяем, действительно ли value изменился извне
    const valueChanged = 
      lastEmittedValueRef.current?.date !== value?.date ||
      lastEmittedValueRef.current?.startTime !== value?.startTime ||
      lastEmittedValueRef.current?.endTime !== value?.endTime;

    // При первом монтировании или если значение изменилось извне, обновляем состояние
    if (!isInitializedRef.current || valueChanged) {
      if (value?.date) {
        try {
          const date = parse(value.date, "yyyy-MM-dd", new Date());
          if (isValid(date)) {
            setDay(format(date, "dd"));
            setMonth(format(date, "MM"));
            setYear(format(date, "yyyy"));
          }
        } catch {
          // Игнорируем ошибки парсинга
        }
      } else {
        setDay("");
        setMonth("");
        setYear("");
      }

      if (value?.startTime) {
        setStartTime(value.startTime);
      } else {
        setStartTime("");
      }

      if (value?.endTime) {
        setEndTime(value.endTime);
      } else {
        setEndTime("");
      }

      lastEmittedValueRef.current = value;
      isInitializedRef.current = true;
    }
  }, [value]);

  // Функции для перехода между сегментами даты
  const focusDay = () => dayRef.current?.focus();
  const focusMonth = () => monthRef.current?.focus();
  const focusYear = () => yearRef.current?.focus();

  // Обновление значения при изменении сегментов (с защитой от циклов)
  const updateValue = React.useCallback(() => {
    let dateStr = "";
    if (day && month && year) {
      try {
        const date = parse(`${year}-${month}-${day}`, "yyyy-MM-dd", new Date());
        if (isValid(date)) {
          dateStr = format(date, "yyyy-MM-dd");
        }
      } catch {
        // Игнорируем ошибки
      }
    }

    const newValue = {
      date: dateStr,
      startTime: startTime || "",
      endTime: endTime || "",
    };

    // Обновляем только если значение действительно изменилось
    if (
      lastEmittedValueRef.current?.date !== newValue.date ||
      lastEmittedValueRef.current?.startTime !== newValue.startTime ||
      lastEmittedValueRef.current?.endTime !== newValue.endTime
    ) {
      lastEmittedValueRef.current = newValue;
      isInternalUpdateRef.current = true; // Помечаем как внутреннее обновление
      onChange(newValue);
    }
  }, [day, month, year, startTime, endTime, onChange]);

  React.useEffect(() => {
    updateValue();
  }, [day, month, year, startTime, endTime, updateValue]);

  // Обработчики изменения сегментов даты
  const handleDayChange = (val: string) => {
    const validated = validateDay(val);
    setDay(validated);
  };

  const handleMonthChange = (val: string) => {
    const validated = validateMonth(val);
    setMonth(validated);
  };

  const handleYearChange = (val: string) => {
    setYear(val);
  };

  // Валидация и ограничение значений
  const validateDay = (val: string): string => {
    if (!val) return "";
    const num = parseInt(val, 10);
    if (isNaN(num)) return "";
    if (num < 1) return "01";
    if (num > 31) return "31";
    return val;
  };

  const validateMonth = (val: string): string => {
    if (!val) return "";
    const num = parseInt(val, 10);
    if (isNaN(num)) return "";
    if (num < 1) return "01";
    if (num > 12) return "12";
    return val;
  };

  // Обработчики изменения времени
  const handleStartTimeChange = (time: string) => {
    setStartTime(time);
  };

  const handleEndTimeChange = (time: string) => {
    setEndTime(time);
  };

  // Обработчик выбора даты из календаря
  const handleCalendarSelect = (date: Date | undefined) => {
    if (date && isValid(date)) {
      setDay(format(date, "dd"));
      setMonth(format(date, "MM"));
      setYear(format(date, "yyyy"));
      setCalendarOpen(false);
    }
  };

  // Получаем выбранную дату для календаря
  const selectedDate = React.useMemo(() => {
    if (day && month && year) {
      try {
        const date = parse(`${year}-${month}-${day}`, "yyyy-MM-dd", new Date());
        if (isValid(date)) {
          return date;
        }
      } catch {
        // Игнорируем ошибки
      }
    }
    return undefined;
  }, [day, month, year]);

  // Проверка на совпадение времени начала и окончания
  const timesMatch = React.useMemo(() => {
    if (startTime && endTime) {
      return startTime === endTime;
    }
    return false;
  }, [startTime, endTime]);

  // Проверка на то, что время начала меньше времени окончания
  const startTimeAfterEndTime = React.useMemo(() => {
    if (startTime && endTime) {
      const parseTimeToMinutes = (timeStr: string): number => {
        const [hours, minutes] = timeStr.split(':').map(Number);
        return hours * 60 + minutes;
      };
      
      const startMinutes = parseTimeToMinutes(startTime);
      const endMinutes = parseTimeToMinutes(endTime);
      return startMinutes >= endMinutes;
    }
    return false;
  }, [startTime, endTime]);

  return (
    <div className={cn("space-y-3", className)}>
      {/* Все поля в одну строку с переносом */}
      <div className="flex flex-wrap items-end gap-3">
        {/* Группа даты */}
        <div className="space-y-1.5 flex-1 min-w-[200px] flex flex-col items-center">
          <label className="text-sm font-medium text-center">Дата</label>
          <div className="flex items-center gap-1.5">
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  disabled={disabled}
                  type="button"
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={handleCalendarSelect}
                  initialFocus
                  locale={ru}
                />
              </PopoverContent>
            </Popover>
            <div
              className={cn(
                "flex items-center justify-center gap-0.5 rounded-md border border-input bg-background px-1.5 py-0.5 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 transition-shadow flex-1 w-full",
                disabled && "opacity-50"
              )}
            >
              <DateSegment
                ref={dayRef}
                value={day}
                onChange={handleDayChange}
                onNext={focusMonth}
                onPrev={focusDay}
                maxChars={2}
                placeholder="ДД"
                disabled={disabled}
                className="border-0 shadow-none focus-visible:ring-0 bg-transparent text-xs rounded-none"
              />
              <span className="text-muted-foreground text-xs">.</span>
              <DateSegment
                ref={monthRef}
                value={month}
                onChange={handleMonthChange}
                onNext={focusYear}
                onPrev={focusDay}
                maxChars={2}
                placeholder="ММ"
                disabled={disabled}
                className="border-0 shadow-none focus-visible:ring-0 bg-transparent text-xs rounded-none"
              />
              <span className="text-muted-foreground text-xs">.</span>
              <DateSegment
                ref={yearRef}
                value={year}
                onChange={handleYearChange}
                onNext={() => {}}
                onPrev={focusMonth}
                maxChars={4}
                placeholder="ГГГГ"
                disabled={disabled}
                className="border-0 shadow-none focus-visible:ring-0 bg-transparent text-xs rounded-none"
              />
            </div>
          </div>
        </div>

        {/* Группа времени начала */}
        <div className="space-y-1.5 flex-1 min-w-[150px] flex flex-col items-center">
          <label className="text-sm font-medium text-center">Время начала</label>
          <TimeInput
            value={startTime}
            onChange={handleStartTimeChange}
            placeholder="09:00"
            disabled={disabled}
            className={cn(
              (timesMatch || startTimeAfterEndTime) && "border-destructive"
            )}
          />
        </div>

        {/* Группа времени конца */}
        <div className="space-y-1.5 flex-1 min-w-[150px] flex flex-col items-center">
          <label className="text-sm font-medium text-center">Время окончания</label>
          <TimeInput
            value={endTime}
            onChange={handleEndTimeChange}
            placeholder="10:00"
            disabled={disabled}
            className={cn(
              (timesMatch || startTimeAfterEndTime) && "border-destructive"
            )}
          />
        </div>
      </div>
      
      {/* Контейнер для сообщений об ошибках - вынесен отдельно, чтобы не влиять на позиционирование полей */}
      {(timesMatch || startTimeAfterEndTime) && (
        <div className="mt-2">
          <p className="text-xs text-destructive text-center">
            {timesMatch 
              ? "Время начала и окончания не должны совпадать"
              : "Время начала должно быть меньше времени окончания"}
          </p>
        </div>
      )}
    </div>
  );
}

