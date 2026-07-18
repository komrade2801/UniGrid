import { useState, useEffect, useRef } from "react";
import { format, addDays, subDays, isToday } from "date-fns";
import { ru } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronLeft, ChevronRight, MapPin, Clock, User, CalendarIcon, Users2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CalendarEvent } from "@/types/calendar";

function studentsLabel(count: number): string {
  const n = Math.abs(count) % 100;
  const n1 = n % 10;
  if (n1 === 1 && n !== 11) return "ученик";
  if (n1 >= 2 && n1 <= 4 && (n < 10 || n >= 20)) return "ученика";
  return "учеников";
}

interface DayCalendarProps {
  events: CalendarEvent[];
  onEventClick?: (event: CalendarEvent) => void;
  onDateClick?: (date: Date, hour?: number) => void;
  onViewDateChange?: (date: Date) => void;
  initialDate?: Date;
}

export function DayCalendar({ events, onEventClick, onDateClick, onViewDateChange, initialDate }: DayCalendarProps) {
  const [currentDate, setCurrentDate] = useState(initialDate || new Date());
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const isMobile = useIsMobile();
  const prevDateRef = useRef<Date | null>(null);
  const isInitialMount = useRef<boolean>(true);
  const prevInitialDateRef = useRef<Date | undefined>(initialDate);

  // Синхронизация с внешней датой (initialDate) при изменении пропса
  useEffect(() => {
    if (initialDate && prevInitialDateRef.current !== initialDate) {
      const initialDay = new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate());
      const currentDay = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
      
      // Обновляем только если дни отличаются
      if (initialDay.getTime() !== currentDay.getTime()) {
        setCurrentDate(initialDate);
        prevDateRef.current = initialDate;
      }
      prevInitialDateRef.current = initialDate;
    }
  }, [initialDate, currentDate]);

  // Уведомляем родительский компонент об изменении даты просмотра
  useEffect(() => {
    // Пропускаем первый рендер - дата уже установлена в родительском компоненте
    if (isInitialMount.current) {
      isInitialMount.current = false;
      prevDateRef.current = currentDate;
      return;
    }
    
    // Проверяем, что дата действительно изменилась
    const prevDate = prevDateRef.current;
    if (!prevDate) {
      prevDateRef.current = currentDate;
      return;
    }
    
    const dateChanged = prevDate.getFullYear() !== currentDate.getFullYear() || 
                        prevDate.getMonth() !== currentDate.getMonth() ||
                        prevDate.getDate() !== currentDate.getDate();
    
    if (dateChanged && onViewDateChange) {
      prevDateRef.current = currentDate;
      onViewDateChange(currentDate);
    }
  }, [currentDate, onViewDateChange]);


  const dateStr = format(currentDate, "yyyy-MM-dd");
  const dayEvents = events
    .filter(event => event.date === dateStr)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const isCurrentDay = isToday(currentDate);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        {/* Date Picker */}
        <div className="flex items-center gap-2">
          <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "justify-start text-left font-normal min-w-[240px]",
                  !currentDate && "text-muted-foreground"
                )}
                data-testid="button-date-picker"
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {currentDate ? (
                  format(currentDate, "EEEE, d MMMM yyyy", { locale: ru })
                ) : (
                  <span>Выберите дату</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={currentDate}
                onSelect={(date) => {
                  if (date) {
                    setCurrentDate(date);
                    setDatePickerOpen(false);
                  }
                }}
                locale={ru}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          
          {/* Quick navigation buttons */}
          <div className="flex gap-1">
            <Button
              size="icon"
              variant="outline"
              onClick={() => setCurrentDate(subDays(currentDate, 1))}
              data-testid="button-prev-day"
              title="Предыдущий день"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              onClick={() => setCurrentDate(new Date())}
              data-testid="button-today"
              title="Сегодня"
            >
              <CalendarIcon className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              onClick={() => setCurrentDate(addDays(currentDate, 1))}
              data-testid="button-next-day"
              title="Следующий день"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Счетчик событий */}
      <div className="flex items-center justify-between px-2 py-1 bg-muted/30 rounded-md">
        <span className="text-sm text-muted-foreground">
          Всего событий: <span className="font-semibold text-foreground">{dayEvents.length}</span>
        </span>
        {onDateClick && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onDateClick(currentDate)}
            data-testid="button-add-event-day"
          >
            + Добавить событие
          </Button>
        )}
      </div>

      {/* Список событий */}
      {dayEvents.length === 0 ? (
        <Card className="overflow-hidden">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="text-muted-foreground mb-2">
              <Clock className="h-12 w-12 mx-auto mb-3 opacity-50" />
            </div>
            <p className="text-lg font-medium text-muted-foreground">
              Нет событий на этот день
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {isCurrentDay ? "Сегодня пока нет запланированных событий" : "На выбранный день нет событий"}
            </p>
          </div>
        </Card>
      ) : isMobile ? (
        /* Мобильная версия: карточки без скролла, растягиваются на всю страницу */
        <div className="space-y-3">
          {dayEvents.map((event) => (
            <Card
              key={event.id}
              className="overflow-hidden cursor-pointer hover-elevate transition-shadow"
              onClick={() => onEventClick?.(event)}
              data-testid={`day-event-${event.id}`}
            >
              <div
                className="p-3 border-l-4"
                style={{ borderLeftColor: event.color }}
              >
                <h3
                  className="font-semibold text-sm mb-2"
                  style={{ color: event.color }}
                >
                  {event.title}
                </h3>
                <div className="space-y-1.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 flex-shrink-0" />
                    <span className="font-medium">{event.startTime} - {event.endTime}</span>
                  </div>
                  {event.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
                      <span className="truncate">{event.location}</span>
                    </div>
                  )}
                  {event.trainerName && (
                    <div className="flex items-center gap-2">
                      <User className="h-3.5 w-3.5 flex-shrink-0" />
                      <span className="truncate">{event.trainerName}</span>
                    </div>
                  )}
                  {event.eventId != null && event.studentsCount !== undefined && (
                    <div className="flex items-center gap-2">
                      <Users2 className="h-3.5 w-3.5 flex-shrink-0" />
                      <span>{event.studentsCount} {studentsLabel(event.studentsCount)}</span>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        /* Десктоп: список внутри Card со скроллом */
        <Card className="overflow-hidden">
          <div className="overflow-y-auto max-h-[calc(100vh-350px)] min-h-[400px]">
            <div className="divide-y divide-border">
              {dayEvents.map((event) => (
                <div
                  key={event.id}
                  className="p-4 cursor-pointer hover:bg-accent/50 transition-colors"
                  onClick={() => onEventClick?.(event)}
                  data-testid={`day-event-${event.id}`}
                >
                  <div className="flex items-start gap-3">
                    {/* Цветовой индикатор */}
                    <div 
                      className="w-1 h-full min-h-[60px] rounded-full flex-shrink-0"
                      style={{ backgroundColor: event.color }}
                    />
                    
                    {/* Основная информация */}
                    <div className="flex-1 min-w-0">
                      <h3 
                        className="font-semibold text-base mb-2 truncate"
                        style={{ color: event.color }}
                      >
                        {event.title}
                      </h3>
                      
                      <div className="grid grid-cols-2 gap-2 text-sm text-muted-foreground">
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 flex-shrink-0" />
                            <span className="font-medium">
                              {event.startTime} - {event.endTime}
                            </span>
                          </div>
                          {event.trainerName && (
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4 flex-shrink-0" />
                              <span className="truncate">{event.trainerName}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-2">
                          {event.location && (
                            <div className="flex items-center gap-2">
                              <MapPin className="h-4 w-4 flex-shrink-0" />
                              <span className="truncate">{event.location}</span>
                            </div>
                          )}
                          {event.eventId != null && event.studentsCount !== undefined && (
                            <div className="flex items-center gap-2">
                              <Users2 className="h-4 w-4 flex-shrink-0" />
                              <span>{event.studentsCount} {studentsLabel(event.studentsCount)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
