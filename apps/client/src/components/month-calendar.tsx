import { useState, useEffect, useRef } from "react";
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, addMonths, subMonths, isSameMonth, isSameDay, isToday } from "date-fns";
import { ru } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight, MapPin, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CalendarEvent } from "@/types/calendar";

interface MonthCalendarProps {
  events: CalendarEvent[];
  onEventClick?: (event: CalendarEvent) => void;
  onDateClick?: (date: Date) => void;
  onViewDateChange?: (date: Date) => void; // Колбэк для обновления текущей даты просмотра
  initialDate?: Date; // Начальная дата для синхронизации с родительским компонентом
}

export function MonthCalendar({ events, onEventClick, onDateClick, onViewDateChange, initialDate }: MonthCalendarProps) {
  const [currentMonth, setCurrentMonth] = useState(initialDate || new Date());
  const prevMonthRef = useRef<Date | null>(null);
  const isInitialMount = useRef<boolean>(true);
  const prevInitialDateRef = useRef<Date | undefined>(initialDate);
  
  // Синхронизация с внешней датой (initialDate) при изменении пропса
  useEffect(() => {
    if (initialDate && prevInitialDateRef.current !== initialDate) {
      const initialMonth = new Date(initialDate.getFullYear(), initialDate.getMonth(), 1);
      const currentMonthDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
      
      // Обновляем только если месяцы отличаются
      if (initialMonth.getTime() !== currentMonthDate.getTime()) {
        setCurrentMonth(initialDate);
        prevMonthRef.current = initialDate;
      }
      prevInitialDateRef.current = initialDate;
    }
  }, [initialDate, currentMonth]);
  
  // Уведомляем родительский компонент об изменении даты просмотра
  // Используем useRef для отслеживания предыдущей даты, чтобы избежать циклических обновлений
  useEffect(() => {
    // Пропускаем первый рендер - дата уже установлена в родительском компоненте
    if (isInitialMount.current) {
      isInitialMount.current = false;
      prevMonthRef.current = currentMonth;
      return;
    }
    
    // Проверяем, что месяц действительно изменился (сравниваем только год и месяц)
    const prevMonth = prevMonthRef.current;
    if (!prevMonth) {
      prevMonthRef.current = currentMonth;
      return;
    }
    
    const monthChanged = prevMonth.getFullYear() !== currentMonth.getFullYear() || 
                         prevMonth.getMonth() !== currentMonth.getMonth();
    
    if (monthChanged && onViewDateChange) {
      prevMonthRef.current = currentMonth;
      onViewDateChange(currentMonth);
    }
  }, [currentMonth]); // Убрали onViewDateChange из зависимостей, чтобы избежать цикла
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [isDayDialogOpen, setIsDayDialogOpen] = useState(false);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const calendarStart = startOfWeek(monthStart, { locale: ru });
  const calendarEnd = endOfWeek(monthEnd, { locale: ru });

  const days = [];
  let day = calendarStart;
  while (day <= calendarEnd) {
    days.push(day);
    day = addDays(day, 1);
  }

  const getEventsForDay = (date: Date) => {
    const dateStr = format(date, "yyyy-MM-dd");
    return events.filter(event => event.date === dateStr).sort((a, b) => {
      const timeA = a.startTime;
      const timeB = b.startTime;
      return timeA.localeCompare(timeB);
    });
  };

  const handleDayClick = (day: Date) => {
    setSelectedDay(day);
    setIsDayDialogOpen(true);
    // onDateClick теперь вызывается только при нажатии на кнопку "Добавить событие"
  };

  const weekDays = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];

  const selectedDayEvents = selectedDay ? getEventsForDay(selectedDay) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl sm:text-2xl font-bold" data-testid="text-current-month">
          {format(currentMonth, "LLLL yyyy", { locale: ru })}
        </h2>
        <div className="flex gap-2">
          <Button
            size="icon"
            variant="outline"
            onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
            data-testid="button-prev-month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            onClick={() => setCurrentMonth(new Date())}
            data-testid="button-today"
            className="hidden sm:inline-flex"
          >
            Сегодня
          </Button>
          <Button
            size="icon"
            variant="outline"
            onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
            data-testid="button-next-month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Card className="p-2 sm:p-4">
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {weekDays.map((day, index) => (
            <div
              key={index}
              className="text-center font-semibold text-xs sm:text-sm py-2 text-muted-foreground"
            >
              {day}
            </div>
          ))}
          {days.map((day, index) => {
            const dayEvents = getEventsForDay(day);
            const isCurrentMonth = isSameMonth(day, currentMonth);
            const isCurrentDay = isToday(day);
            const maxEvents = window.innerWidth < 640 ? 1 : 3;

            return (
              <div
                key={index}
                className={cn(
                  "min-h-16 sm:min-h-20 p-1 sm:p-1.5 border rounded-md cursor-pointer transition-colors",
                  isCurrentMonth ? "bg-card" : "bg-muted/30",
                  isCurrentDay && "ring-2 ring-primary",
                  "hover-elevate"
                )}
                onClick={() => handleDayClick(day)}
                data-testid={`calendar-day-${format(day, "yyyy-MM-dd")}`}
              >
                <div
                  className={cn(
                    "text-xs sm:text-sm mb-1 font-medium",
                    !isCurrentMonth && "text-muted-foreground",
                    isCurrentDay && "text-primary font-bold"
                  )}
                >
                  {format(day, "d")}
                </div>
                <div className="space-y-0.5 sm:space-y-1">
                  {dayEvents.slice(0, maxEvents).map((event) => (
                    <div
                      key={event.id}
                      className="text-[10px] sm:text-xs px-1 py-0.5 rounded truncate cursor-pointer hover-elevate flex items-center gap-1"
                      style={{
                        backgroundColor: event.color,
                        color: "#fff",
                        borderStyle: 'solid',
                        borderWidth: '1px',
                        borderColor: 'transparent',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEventClick?.(event);
                      }}
                      data-testid={`event-${event.id}`}
                    >
                      <span className="hidden sm:inline">{event.startTime} </span>
                      <span className="truncate">{event.title}</span>
                      {event.trainerName && (
                        <span className="text-[8px] flex-shrink-0 ml-0.5" title={`Тренер: ${event.trainerName}`}>
                          👤
                        </span>
                      )}
                    </div>
                  ))}
                  {dayEvents.length > maxEvents && (
                    <div className="text-[10px] sm:text-xs text-muted-foreground px-1">
                      +{dayEvents.length - maxEvents}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Dialog open={isDayDialogOpen} onOpenChange={setIsDayDialogOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedDay && format(selectedDay, "EEEE, d MMMM yyyy", { locale: ru })}
            </DialogTitle>
            <DialogDescription>
              События на этот день
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 mt-4">
            {selectedDayEvents.length === 0 ? (
              <div className="text-center text-muted-foreground py-4">
                Нет событий на этот день
              </div>
            ) : (
              selectedDayEvents.map((event) => (
                <div
                  key={event.id}
                  className="rounded-lg border-2 p-3 cursor-pointer hover-elevate transition-shadow"
                  style={{
                    borderColor: event.color,
                    backgroundColor: `${event.color}15`,
                  }}
                  onClick={() => {
                    onEventClick?.(event);
                    setIsDayDialogOpen(false);
                  }}
                  data-testid={`dialog-event-${event.id}`}
                >
                  <div className="font-semibold text-sm mb-1" style={{ color: event.color }}>
                    {event.title}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {event.startTime} - {event.endTime}
                  </div>
                  {event.location && (
                    <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3 flex-shrink-0" />
                      <span>{event.location}</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          {/* Кнопка "Добавить событие" в футере диалога */}
          {onDateClick && (
            <div className="mt-4 pt-4 border-t">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  if (selectedDay) {
                    setIsDayDialogOpen(false);
                    onDateClick(selectedDay);
                  }
                }}
                data-testid="button-add-event-from-dialog"
              >
                <Plus className="h-4 w-4 mr-2" />
                Добавить событие
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
