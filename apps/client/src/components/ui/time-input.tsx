import * as React from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { DateSegment } from "@/components/ui/date-segment";

interface TimeInputProps {
  value?: string; // Формат "HH:MM" или "H:MM" или "HH:M" или "H:M"
  onChange: (value: string) => void; // Возвращает "HH:MM"
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  onBlur?: () => void;
  onFocus?: () => void;
}

export const TimeInput = React.forwardRef<HTMLDivElement, TimeInputProps>(
  (
    {
      value = "",
      onChange,
      disabled = false,
      placeholder = "09:00",
      className,
      onBlur,
      onFocus,
    },
    ref
  ) => {
    // Парсим значение времени
    const parseTime = (timeStr: string): { hour: string; minute: string } => {
      if (!timeStr) return { hour: "", minute: "" };
      const parts = timeStr.split(":");
      return {
        hour: parts[0] || "",
        minute: parts[1] || "",
      };
    };

    const { hour: initialHour, minute: initialMinute } = parseTime(value);
    const [hour, setHour] = React.useState<string>(initialHour);
    const [minute, setMinute] = React.useState<string>(initialMinute);

    // Синхронизация с внешним value
    React.useEffect(() => {
      const parsed = parseTime(value);
      setHour(parsed.hour);
      setMinute(parsed.minute);
    }, [value]);

    // Refs для сегментов
    const hourRef = React.useRef<HTMLInputElement>(null);
    const minuteRef = React.useRef<HTMLInputElement>(null);
    const containerRef = React.useRef<HTMLDivElement>(null);

    // Функции для перехода между сегментами
    const focusHour = () => hourRef.current?.focus();
    const focusMinute = () => minuteRef.current?.focus();

    // Валидация часов (0-23)
    const validateHour = (val: string): string => {
      if (!val) return "";
      const num = parseInt(val, 10);
      if (isNaN(num)) return "";
      if (num < 0) return "00";
      if (num > 23) return "23";
      return val;
    };

    // Валидация минут (0-59)
    const validateMinute = (val: string): string => {
      if (!val) return "";
      const num = parseInt(val, 10);
      if (isNaN(num)) return "";
      if (num < 0) return "00";
      if (num > 59) return "59";
      return val;
    };

    // Формируем полное значение времени в формате "HH:MM"
    const formatTime = (h: string, m: string): string => {
      const hFormatted = h.padStart(2, "0");
      const mFormatted = m.padStart(2, "0");
      if (hFormatted && mFormatted) {
        return `${hFormatted}:${mFormatted}`;
      }
      return "";
    };

    // Обработчик изменения часов
    const handleHourChange = (val: string) => {
      // DateSegment может передать уже отформатированное значение (с нулями)
      const validated = validateHour(val);
      setHour(validated);
      
      // Если введено 2 цифры, автоматически переходим к минутам
      if (validated.length === 2) {
        setTimeout(() => {
          focusMinute();
        }, 0);
      }
      
      // Формируем и отправляем значение только если оба сегмента заполнены и отформатированы
      if (validated && minute && validated.length === 2 && minute.length === 2) {
        const timeStr = formatTime(validated, minute);
        if (timeStr) {
          onChange(timeStr);
        }
      }
    };

    // Обработчик изменения минут
    const handleMinuteChange = (val: string) => {
      // DateSegment может передать уже отформатированное значение (с нулями)
      const validated = validateMinute(val);
      setMinute(validated);
      
      // Формируем и отправляем значение только если оба сегмента заполнены и отформатированы
      if (hour && validated && hour.length === 2 && validated.length === 2) {
        const timeStr = formatTime(hour, validated);
        if (timeStr) {
          onChange(timeStr);
        }
      }
    };

    // Обработчик потери фокуса контейнера - форматируем значения
    const handleContainerBlur = React.useCallback((e: React.FocusEvent) => {
      // Проверяем, что фокус не перешел на другой сегмент внутри контейнера
      const relatedTarget = e.relatedTarget as HTMLElement;
      if (relatedTarget && containerRef.current?.contains(relatedTarget)) {
        return; // Фокус остался внутри контейнера
      }
      
      // Автоматически дополняем нулями слева
      let hFormatted = hour;
      let mFormatted = minute;
      let needsUpdate = false;
      
      if (hour && hour.length > 0 && hour.length < 2) {
        hFormatted = hour.padStart(2, "0");
        setHour(hFormatted);
        needsUpdate = true;
      }
      if (minute && minute.length > 0 && minute.length < 2) {
        mFormatted = minute.padStart(2, "0");
        setMinute(mFormatted);
        needsUpdate = true;
      }
      
      // Отправляем отформатированное значение только если оба сегмента заполнены
      if (hFormatted && mFormatted && hFormatted.length === 2 && mFormatted.length === 2) {
        const timeStr = formatTime(hFormatted, mFormatted);
        if (timeStr) {
          onChange(timeStr);
        }
      } else if (needsUpdate && hFormatted && mFormatted && hFormatted.length === 2 && mFormatted.length === 2) {
        // Если мы только что отформатировали, отправляем значение
        const timeStr = formatTime(hFormatted, mFormatted);
        if (timeStr) {
          onChange(timeStr);
        }
      }
      
      if (onBlur) {
        onBlur();
      }
    }, [hour, minute, onChange, onBlur]);

    // Обработчик получения фокуса
    const handleFocus = () => {
      // При фокусе на контейнере, фокусируемся на часах
      if (!hourRef.current?.matches(":focus") && !minuteRef.current?.matches(":focus")) {
        focusHour();
      }
      if (onFocus) {
        onFocus();
      }
    };

    // Извлекаем классы для ошибок из className
    const hasError = className?.includes("border-destructive");
    const otherClasses = className?.split(" ").filter(c => !c.includes("border-destructive")).join(" ") || "";

    return (
      <div
        ref={containerRef}
        className={cn("relative w-full", otherClasses)}
        onFocus={handleFocus}
        onBlur={handleContainerBlur}
        tabIndex={-1}
      >
        <Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none z-10" />
        <div
          className={cn(
            "flex justify-center items-center gap-px rounded-md border bg-background px-0.5 py-0.5 pl-5 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 transition-shadow w-full",
            hasError 
              ? "border-destructive focus-within:ring-destructive" 
              : "border-input",
            disabled && "opacity-50 cursor-not-allowed"
          )}
        >
          <DateSegment
            ref={hourRef}
            value={hour}
            onChange={handleHourChange}
            onNext={() => {
              // При переходе к следующему сегменту форматируем текущий (если неполное значение)
              // Используем функциональное обновление для получения актуального значения
              // (избегаем race condition, когда onNext вызывается до обновления состояния)
              setHour((currentHour) => {
                if (currentHour && currentHour.length > 0 && currentHour.length < 2) {
                  const formatted = currentHour.padStart(2, "0");
                  // Если минуты уже заполнены, отправляем полное значение
                  if (minute && minute.length === 2) {
                    const timeStr = formatTime(formatted, minute);
                    if (timeStr) onChange(timeStr);
                  }
                  return formatted;
                }
                return currentHour;
              });
              focusMinute();
            }}
            onPrev={() => {}}
            maxChars={2}
            placeholder="ЧЧ"
            disabled={disabled}
            className="border-0 shadow-none focus-visible:ring-0 bg-transparent text-sm rounded-none px-1 py-0.5"
          />
          <span className="text-muted-foreground text-sm font-medium">:</span>
          <DateSegment
            ref={minuteRef}
            value={minute}
            onChange={handleMinuteChange}
            onNext={() => {
              // При завершении ввода минут (2 цифры) убираем фокус
              // DateSegment сам форматирует при blur
              minuteRef.current?.blur();
            }}
            onPrev={() => {
              // При переходе назад форматируем текущий сегмент (если неполное значение)
              if (minute && minute.length > 0 && minute.length < 2) {
                const formatted = minute.padStart(2, "0");
                setMinute(formatted);
                if (hour && hour.length === 2) {
                  const timeStr = formatTime(hour, formatted);
                  if (timeStr) onChange(timeStr);
                }
              }
              focusHour();
            }}
            maxChars={2}
            placeholder="ММ"
            disabled={disabled}
            className="border-0 shadow-none focus-visible:ring-0 bg-transparent text-sm rounded-none px-1 py-0.5"
          />
        </div>
      </div>
    );
  }
);

TimeInput.displayName = "TimeInput";
