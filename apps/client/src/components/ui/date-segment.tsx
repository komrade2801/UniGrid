import * as React from "react";
import { cn } from "@/lib/utils";

interface DateSegmentProps {
  value: string;
  onChange: (value: string) => void;
  onNext?: () => void;
  onPrev?: () => void;
  maxChars: number;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
  autoFocus?: boolean;
}

export const DateSegment = React.forwardRef<HTMLInputElement, DateSegmentProps>(
  (
    {
      value,
      onChange,
      onNext,
      onPrev,
      maxChars,
      placeholder,
      disabled,
      className,
      inputRef,
      autoFocus,
    },
    ref
  ) => {
    const internalRef = React.useRef<HTMLInputElement>(null);
    // Используем inputRef если передан, иначе ref, иначе внутренний ref
    const segmentRef = inputRef || (ref as React.RefObject<HTMLInputElement>) || internalRef;
    const [localValue, setLocalValue] = React.useState(value || "");

    React.useEffect(() => {
      setLocalValue(value || "");
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      // Удаляем все символы кроме цифр
      let val = e.target.value.replace(/\D/g, "");
      
      // Ограничиваем длину
      if (val.length > maxChars) {
        val = val.slice(0, maxChars);
      }
      
      setLocalValue(val);
      onChange(val);

      // Автоматический переход к следующему сегменту
      if (val.length === maxChars && onNext) {
        // Небольшая задержка для корректного перехода фокуса
        setTimeout(() => {
          onNext();
        }, 0);
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      // Backspace на пустом сегменте переносит фокус назад
      if (e.key === "Backspace" && localValue.length === 0 && onPrev) {
        e.preventDefault();
        onPrev();
        return;
      }

      // Стрелка влево на начале сегмента переносит фокус назад
      if (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0 && onPrev) {
        e.preventDefault();
        onPrev();
        return;
      }

      // Стрелка вправо в конце сегмента переносит фокус вперед
      if (
        e.key === "ArrowRight" &&
        e.currentTarget.selectionStart === localValue.length &&
        localValue.length === maxChars &&
        onNext
      ) {
        e.preventDefault();
        onNext();
        return;
      }

      // Разрешаем служебные клавиши
      const allowedKeys = [
        "Backspace",
        "Delete",
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Tab",
        "Enter",
        "Home",
        "End",
      ];

      if (allowedKeys.includes(e.key)) {
        return;
      }

      // Разрешаем только цифры
      if (!/[0-9]/.test(e.key)) {
        e.preventDefault();
        return;
      }
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      // Выделяем весь текст при фокусе, чтобы новый ввод заменял содержимое
      e.target.select();
    };

    const handleBlur = () => {
      // Авто-коррекция: если введена одна цифра, дополняем нулем слева
      if (localValue.length > 0 && localValue.length < maxChars) {
        const corrected = localValue.padStart(maxChars, "0");
        setLocalValue(corrected);
        onChange(corrected);
      }
    };

    // Используем ref callback для поддержки всех вариантов
    const setRef = React.useCallback(
      (node: HTMLInputElement | null) => {
        if (inputRef) {
          (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = node;
        }
        if (typeof ref === "function") {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLInputElement | null>).current = node;
        }
        internalRef.current = node;
      },
      [inputRef, ref]
    );

    return (
      <input
        ref={setRef}
        type="text"
        inputMode="numeric"
        value={localValue}
        onChange={handleChange}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        maxLength={maxChars}
        className={cn(
          "flex h-7 rounded-md border border-input bg-background px-1.5 py-1 text-center text-xs ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50",
          maxChars === 2 ? "w-12" : "w-16",
          className
        )}
      />
    );
  }
);

DateSegment.displayName = "DateSegment";

