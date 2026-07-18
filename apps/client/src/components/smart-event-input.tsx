import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { parseEventInput, ParsedEvent } from "@/lib/event-parser";
import { Calendar, Clock, Repeat } from "lucide-react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

interface SmartEventInputProps {
  value: string;
  onChange: (value: string) => void;
  onParsedChange?: (parsed: ParsedEvent) => void;
}

export function SmartEventInput({ value, onChange, onParsedChange }: SmartEventInputProps) {
  const [parsed, setParsed] = useState<ParsedEvent | null>(null);

  useEffect(() => {
    if (value) {
      const result = parseEventInput(value);
      setParsed(result);
      onParsedChange?.(result);
    } else {
      setParsed(null);
    }
  }, [value, onParsedChange]);

  const getRecurrenceText = (pattern?: ParsedEvent["recurrencePattern"]) => {
    if (!pattern) return null;

    if (pattern.type === "daily") {
      return "Каждый день";
    } else if (pattern.type === "weekly") {
      if (pattern.daysOfWeek && pattern.daysOfWeek.length > 0) {
        const dayNames = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];
        // daysOfWeek: 0=Sunday, 1=Monday, ... -> map to: 6=Sunday, 0=Monday, ...
        return `Каждую неделю: ${pattern.daysOfWeek.map(d => dayNames[(d + 6) % 7]).join(", ")}`;
      }
      return "Каждую неделю";
    } else if (pattern.type === "monthly") {
      return "Каждый месяц";
    }
    return null;
  };

  const formatDateDisplay = (dateStr?: string) => {
    if (!dateStr) return null;
    try {
      const date = new Date(dateStr);
      return format(date, "d MMMM, EEEEEE", { locale: ru });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="smart-input">Быстрое создание события</Label>
      <Input
        id="smart-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Например: Совещание завтра в 14:00 или Тренировка каждый понедельник с 10:00 до 11:00"
        className="text-base"
        data-testid="input-smart-event"
      />
      
      {parsed && (parsed.date || parsed.startTime || parsed.recurring) && (
        <Card className="p-3">
          <div className="flex flex-wrap gap-2">
            {parsed.date && (
              <Badge variant="secondary" className="gap-1" data-testid="badge-date">
                <Calendar className="h-3 w-3" />
                {formatDateDisplay(parsed.date)}
              </Badge>
            )}
            
            {parsed.startTime && (
              <Badge variant="secondary" className="gap-1" data-testid="badge-time">
                <Clock className="h-3 w-3" />
                {parsed.startTime}
                {parsed.endTime && ` - ${parsed.endTime}`}
              </Badge>
            )}
            
            {parsed.recurring && parsed.recurrencePattern && (
              <Badge variant="secondary" className="gap-1" data-testid="badge-recurring">
                <Repeat className="h-3 w-3" />
                {getRecurrenceText(parsed.recurrencePattern)}
              </Badge>
            )}
          </div>
          
          {parsed.title && parsed.title !== value && (
            <div className="mt-2 text-sm text-muted-foreground">
              Название: <span className="font-medium text-foreground">{parsed.title}</span>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
