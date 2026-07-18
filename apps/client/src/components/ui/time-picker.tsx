import * as React from "react";
import { Input } from "@/components/ui/input";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface TimePickerProps {
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  onComplete?: () => void; // Callback когда время полностью введено
  inputRef?: React.RefObject<HTMLInputElement>; // Ref для управления фокусом извне
}

export function TimePicker({ value, onChange, disabled, placeholder = "09:00", onComplete, inputRef: externalInputRef }: TimePickerProps) {
  const [inputValue, setInputValue] = React.useState<string>(value || "");
  const internalInputRef = React.useRef<HTMLInputElement>(null);
  const timeInputRef = externalInputRef || internalInputRef;

  React.useEffect(() => {
    if (value) {
      setInputValue(value);
    } else {
      setInputValue("");
    }
  }, [value]);

  const validateTime = (timeStr: string): boolean => {
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):([0-5][0-9])$/;
    return timeRegex.test(timeStr);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value;
    
    // Удаляем все символы кроме цифр (двоеточие добавляем автоматически)
    const digitsOnly = val.replace(/[^0-9]/g, "");
    
    // Ограничиваем ввод: максимум 4 цифры (2 для часов, 2 для минут)
    const digits = digitsOnly.slice(0, 4);
    
    // Формируем значение с двоеточием
    let formattedValue = "";
    if (digits.length === 0) {
      formattedValue = "";
    } else if (digits.length <= 2) {
      formattedValue = digits;
    } else {
      // Если больше 2 цифр, добавляем двоеточие после первых двух
      formattedValue = digits.slice(0, 2) + ":" + digits.slice(2, 4);
    }
    
    setInputValue(formattedValue);

    // Если введено полное время в формате HH:MM, валидируем и применяем
    if (formattedValue.length === 5 && validateTime(formattedValue)) {
      onChange(formattedValue);
      // Вызываем onComplete когда время полностью введено
      if (onComplete) {
        setTimeout(() => {
          onComplete();
        }, 0);
      }
    } else if (formattedValue.length === 0) {
      // Разрешаем пустое значение
      onChange("");
    }
    
    // Если введено 2 цифры и теперь есть двоеточие, устанавливаем курсор после двоеточия
    if (digits.length === 2 && formattedValue.includes(":") && formattedValue.length === 3) {
      setTimeout(() => {
        const input = timeInputRef.current;
        if (input) {
          // Устанавливаем курсор после двоеточия (позиция 3)
          input.setSelectionRange(3, 3);
        }
      }, 0);
    }
  };

  const handleInputBlur = () => {
    // При потере фокуса валидируем и форматируем значение
    if (inputValue && !validateTime(inputValue)) {
      // Если значение невалидно, восстанавливаем предыдущее значение
      setInputValue(value || "");
    } else if (inputValue && validateTime(inputValue)) {
      // Если значение валидно, применяем его
      onChange(inputValue);
    } else if (!inputValue && value) {
      // Если поле пустое, но было значение, восстанавливаем
      setInputValue(value);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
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
      // При Tab переходим к следующему полю
      if (e.key === "Tab") {
        if (inputValue.length === 5 && validateTime(inputValue)) {
          // Если время введено полностью, вызываем onComplete
          if (onComplete && !e.shiftKey) {
            e.preventDefault();
            onComplete();
          }
        }
      }
      return;
    }

    // Разрешаем только цифры (двоеточие добавляется автоматически)
    if (!/[0-9]/.test(e.key)) {
      e.preventDefault();
      return;
    }

    // Ограничиваем ввод: максимум 4 цифры (2 для часов, 2 для минут)
    const digitsOnly = inputValue.replace(/[^0-9]/g, "");
    if (digitsOnly.length >= 4) {
      // Если уже введено 4 цифры, не позволяем вводить больше
      e.preventDefault();
      return;
    }
  };

  return (
    <div className="relative w-full">
      <Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none z-10" />
      <Input
        ref={timeInputRef}
        type="text"
        value={inputValue}
        onChange={handleInputChange}
        onBlur={handleInputBlur}
        onKeyDown={handleInputKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          "pl-9",
          !inputValue && "text-muted-foreground"
        )}
        maxLength={5}
        inputMode="numeric"
      />
    </div>
  );
}

