import { useState, useMemo, useRef, useEffect } from "react";
import { format, startOfWeek, endOfWeek, eachDayOfInterval, addWeeks, subWeeks, isToday, parse } from "date-fns";
import { ru } from "date-fns/locale";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, MapPin, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CalendarEvent } from "@/types/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface WeekCalendarProps {
  events: CalendarEvent[];
  onEventClick?: (event: CalendarEvent) => void;
  onDateClick?: (date: Date, hour?: number) => void;
  onViewDateChange?: (date: Date) => void; // Колбэк для обновления текущей даты просмотра
  initialDate?: Date; // Начальная дата для синхронизации с родительским компонентом
}

// Константы для конфигурации сетки
const START_HOUR = 6;
const END_HOUR = 23;
const HOURS_COUNT = END_HOUR - START_HOUR + 1;
const HOUR_HEIGHT = 100; // Высота одного часа в пикселях (увеличено для размещения строк с подложкой)
const MIN_EVENT_WIDTH = 95; // Почти полная ширина для вертикального режима
const MAX_VISIBLE_EVENTS_PER_SLOT = 1; // Максимум видимых событий в одном временном слоте (только 1)
const OVERFLOW_BUTTON_HEIGHT = 20; // Высота кнопки для просмотра сгруппированных событий
const COMPACT_EVENT_HEIGHT = 78; // Высота компактного события в пикселях (чтобы поместилось событие + кнопка в 100px: 78px + 2px + 20px = 100px)
const EVENT_VERTICAL_SPACING = 2; // Отступ между событием и кнопкой в пикселях
const WEEK_DAYS = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];

interface EventLayout {
  event: CalendarEvent;
  top: number;
  height: number;
  left: number;
  width: number;
  zIndex: number;
  isOvercrowded: boolean;
  columnIndex: number;
  isOverflow?: boolean; // Является ли это индикатором overflow
  hiddenEvents?: CalendarEvent[]; // Скрытые события для overflow индикатора
  slotStart?: number; // Начало временного слота в минутах
  slotEnd?: number; // Конец временного слота в минутах
  slotIndex?: number; // Индекс временного слота
}

interface TimeSlotInfo {
  startMinutes: number;
  endMinutes: number;
  events: CalendarEvent[];
  needsExpansion: boolean; // Нужно ли расширять слот
  expandedHeight?: number; // Высота расширенного слота
}

// Компонент индикатора текущего времени
function CurrentTimeIndicator({ day }: { day: Date }) {
  const [currentTime, setCurrentTime] = useState(new Date());
  const isCurrentDay = isToday(day);

  useEffect(() => {
    if (!isCurrentDay) return;

    const updateTime = () => setCurrentTime(new Date());
    const interval = setInterval(updateTime, 60000); // Обновляем каждую минуту
    updateTime(); // Обновляем сразу

    return () => clearInterval(interval);
  }, [isCurrentDay]);

  if (!isCurrentDay) return null;

  const now = currentTime;
  const hours = now.getHours();
  const minutes = now.getMinutes();
  
  // Вычисляем позицию относительно START_HOUR
  const minutesFromStart = (hours - START_HOUR) * 60 + minutes;
  const top = (minutesFromStart / 60) * HOUR_HEIGHT;

  // Проверяем, находится ли текущее время в диапазоне отображаемых часов
  if (hours < START_HOUR || hours > END_HOUR) return null;

  return (
    <div
      className="absolute left-0 right-0 z-50 pointer-events-none"
      style={{ top: `${top}px` }}
    >
      <div className="flex items-center">
        <div className="h-0.5 bg-red-500 flex-1" />
        <div className="w-3 h-3 bg-red-500 rounded-full -ml-1.5" />
      </div>
    </div>
  );
}

export function WeekCalendar({ events, onEventClick, onDateClick, onViewDateChange, initialDate }: WeekCalendarProps) {
  const [currentWeek, setCurrentWeek] = useState(initialDate || new Date());
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflowDialog, setOverflowDialog] = useState<{
    day: string;
    events: CalendarEvent[];
  } | null>(null);

  const weekStart = startOfWeek(currentWeek, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(currentWeek, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: weekStart, end: weekEnd });
  
  const prevWeekRef = useRef<Date | null>(null);
  const isInitialMount = useRef<boolean>(true);
  const prevInitialDateRef = useRef<Date | undefined>(initialDate);
  
  // Синхронизация с внешней датой (initialDate) при изменении пропса
  useEffect(() => {
    if (initialDate && prevInitialDateRef.current !== initialDate) {
      const initialWeekStart = startOfWeek(initialDate, { weekStartsOn: 1 });
      const currentWeekStart = startOfWeek(currentWeek, { weekStartsOn: 1 });
      
      // Обновляем только если недели отличаются
      if (initialWeekStart.getTime() !== currentWeekStart.getTime()) {
        setCurrentWeek(initialDate);
        prevWeekRef.current = initialDate;
      }
      prevInitialDateRef.current = initialDate;
    }
  }, [initialDate, currentWeek]);
  
  // Уведомляем родительский компонент об изменении даты просмотра
  // Используем useRef для отслеживания предыдущей недели, чтобы избежать циклических обновлений
  useEffect(() => {
    // Пропускаем первый рендер - дата уже установлена в родительском компоненте
    if (isInitialMount.current) {
      isInitialMount.current = false;
      prevWeekRef.current = currentWeek;
      return;
    }
    
    // Проверяем, что неделя действительно изменилась (сравниваем начало недели)
    const prevWeek = prevWeekRef.current;
    if (!prevWeek) {
      prevWeekRef.current = currentWeek;
      return;
    }
    
    const prevWeekStart = startOfWeek(prevWeek, { weekStartsOn: 1 });
    const currentWeekStart = startOfWeek(currentWeek, { weekStartsOn: 1 });
    const weekChanged = prevWeekStart.getTime() !== currentWeekStart.getTime();
    
    if (weekChanged && onViewDateChange) {
      prevWeekRef.current = currentWeek;
      onViewDateChange(currentWeek);
    }
  }, [currentWeek]); // Убрали onViewDateChange из зависимостей, чтобы избежать цикла

  // Автоскролл к текущему времени при монтировании
  useEffect(() => {
    if (isMobile || !scrollRef.current) return;

    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    
    // Проверяем, находится ли текущее время в диапазоне отображаемых часов
    if (hours < START_HOUR || hours > END_HOUR) return;

    const minutesFromStart = (hours - START_HOUR) * 60 + minutes;
    const scrollTop = (minutesFromStart / 60) * HOUR_HEIGHT - 200; // Смещаем немного выше для лучшей видимости

    scrollRef.current.scrollTop = Math.max(0, scrollTop);
  }, [isMobile, currentWeek]);

  // Функция для парсинга времени в минуты от начала дня
  const parseTimeToMinutes = (timeStr: string): number => {
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
  };

  // Функция для проверки пересечения событий
  const checkEventsOverlap = (event1: CalendarEvent, event2: CalendarEvent): boolean => {
    const start1 = parseTimeToMinutes(event1.startTime);
    const end1 = parseTimeToMinutes(event1.endTime);
    const start2 = parseTimeToMinutes(event2.startTime);
    const end2 = parseTimeToMinutes(event2.endTime);
    return start1 <= end2 && start2 <= end1;
  };

  // Алгоритм расчета позиций событий для одного дня (вертикальный режим с расширяемыми слотами)
  const getDayEventsLayout = (dayEvents: CalendarEvent[], dayStr: string): { layouts: EventLayout[], timeSlots: Map<number, TimeSlotInfo> } => {
    if (dayEvents.length === 0) return { layouts: [], timeSlots: new Map() };

    // Переводим время в минуты от START_HOUR
    const eventsWithTime = dayEvents.map((event) => {
      const startMinutes = parseTimeToMinutes(event.startTime);
      const endMinutes = parseTimeToMinutes(event.endTime);
      
      // Нормализуем время относительно START_HOUR
      const normalizedStart = Math.max(0, startMinutes - START_HOUR * 60);
      const normalizedEnd = Math.max(0, endMinutes - START_HOUR * 60);
      
      return {
        event,
        startMinutes: normalizedStart,
        endMinutes: normalizedEnd,
        duration: normalizedEnd - normalizedStart,
      };
    });

    // Сортируем события по времени начала
    eventsWithTime.sort((a, b) => a.startMinutes - b.startMinutes);

    // Группируем события по часовым слотам
    // Каждый часовой слот = один час (например, 15:00-16:00, 16:00-17:00)
    const hourlySlots = new Map<number, Array<typeof eventsWithTime[0]>>();
  
    // Создаем слоты для каждого часа
    for (let hour = START_HOUR; hour <= END_HOUR; hour++) {
      hourlySlots.set(hour, []);
    }

    // Распределяем события по часовым слотам
    eventsWithTime.forEach((eventData) => {
      const startHour = Math.floor(eventData.startMinutes / 60) + START_HOUR;
      const endHour = Math.floor(eventData.endMinutes / 60) + START_HOUR;
      
      // Событие попадает во все часовые слоты, которые оно пересекает
      for (let hour = startHour; hour <= endHour && hour <= END_HOUR; hour++) {
        if (hour >= START_HOUR) {
          const slotEvents = hourlySlots.get(hour) || [];
          
          // Проверяем, действительно ли событие пересекается с этим часовым слотом
          const slotStartMinutes = (hour - START_HOUR) * 60;
          const slotEndMinutes = slotStartMinutes + 60;
          
          // Событие пересекается со слотом, если:
          // - начинается до конца слота И заканчивается после начала слота
          if (eventData.startMinutes < slotEndMinutes && eventData.endMinutes > slotStartMinutes) {
            slotEvents.push(eventData);
          }
        }
      }
    });

    // Вычисляем стили для каждого события
    const layouts: EventLayout[] = [];
    const expandedTimeSlots = new Map<number, TimeSlotInfo>();

    // Обрабатываем каждый часовой слот
    hourlySlots.forEach((slotEvents, hour) => {
      if (slotEvents.length === 0) return;

      // Удаляем дубликаты событий (если событие попадает в несколько часовых слотов)
      const uniqueEvents = Array.from(
        new Map(slotEvents.map(e => [e.event.id, e])).values()
      );
      uniqueEvents.sort((a, b) => a.startMinutes - b.startMinutes);

      // Вычисляем позицию слота
      const slotStartMinutes = (hour - START_HOUR) * 60;
      const slotTop = (slotStartMinutes / 60) * HOUR_HEIGHT;

      // Если событий несколько - показываем одно, остальные в кнопке
      const hasMultipleEvents = uniqueEvents.length > 1;
      const eventHeight = hasMultipleEvents ? COMPACT_EVENT_HEIGHT : HOUR_HEIGHT;
      const buttonTop = slotTop + COMPACT_EVENT_HEIGHT + EVENT_VERTICAL_SPACING;

      // Показываем первое событие
      if (uniqueEvents.length > 0) {
        const eventData = uniqueEvents[0];
        
        layouts.push({
          event: eventData.event,
          top: slotTop,
          height: eventHeight,
          left: 0,
          width: 100,
          zIndex: 10,
          isOvercrowded: hasMultipleEvents,
          columnIndex: 0,
          slotStart: slotStartMinutes,
          slotEnd: slotStartMinutes + 60,
          slotIndex: hour,
        });
      }

      // Добавляем кнопку для остальных событий
      if (hasMultipleEvents) {
        const hiddenEvents = uniqueEvents.slice(1).map(e => e.event);
        
        layouts.push({
          event: {
            ...uniqueEvents[1].event,
            id: `slot-overflow-${hour}-${dayStr}`,
            title: `+${hiddenEvents.length} еще`,
          },
          top: buttonTop,
          height: OVERFLOW_BUTTON_HEIGHT,
          left: 0,
          width: 100,
          zIndex: 10, // Уменьшаем z-index, чтобы не перекрывать диалог (диалог имеет z-50)
          isOvercrowded: false,
          columnIndex: 0,
          isOverflow: true,
          hiddenEvents,
          slotStart: slotStartMinutes,
          slotEnd: slotStartMinutes + 60,
          slotIndex: hour,
        });
      }
    });

    return { layouts, timeSlots: expandedTimeSlots };
  };

  // Мемоизируем layout для каждого дня
  const dayLayoutsCache = useMemo(() => {
    const layoutsCache = new Map<string, EventLayout[]>();
    const timeSlotsCache = new Map<string, Map<number, TimeSlotInfo>>();
    
    days.forEach((day) => {
      const dayStr = format(day, "yyyy-MM-dd");
      const dayEvents = events.filter((e) => e.date === dayStr);
      const { layouts, timeSlots } = getDayEventsLayout(dayEvents, dayStr);
      layoutsCache.set(dayStr, layouts);
      timeSlotsCache.set(dayStr, timeSlots);
    });
    
    return { layouts: layoutsCache, timeSlots: timeSlotsCache };
  }, [days, events]);

  const getEventsForDay = (day: Date) => {
    const dayStr = format(day, "yyyy-MM-dd");
    return events.filter(event => event.date === dayStr).sort((a, b) => {
      const timeA = parse(a.startTime, "HH:mm", new Date());
      const timeB = parse(b.startTime, "HH:mm", new Date());
      return timeA.getTime() - timeB.getTime();
    });
  };

  // Обработчик клика по дню для создания события
  const handleDayClick = (day: Date, e: React.MouseEvent<HTMLDivElement>) => {
    if (!onDateClick) return;
    
    const rect = e.currentTarget.getBoundingClientRect();
    const clickY = e.clientY - rect.top + (e.currentTarget.scrollTop || 0);
    const clickedHour = START_HOUR + Math.floor(clickY / HOUR_HEIGHT);
    
    // Ограничиваем час в пределах диапазона
    const clampedHour = Math.max(START_HOUR, Math.min(END_HOUR, clickedHour));
    onDateClick(day, clampedHour);
  };

  // Генерация массива часов для отображения
  const hours = Array.from({ length: HOURS_COUNT }, (_, i) => START_HOUR + i);

  if (isMobile) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold" data-testid="text-current-week">
            {format(weekStart, "d MMM", { locale: ru })} - {format(weekEnd, "d MMM yyyy", { locale: ru })}
          </h2>
          <div className="flex gap-2">
            <Button
              size="icon"
              variant="outline"
              onClick={() => setCurrentWeek(subWeeks(currentWeek, 1))}
              data-testid="button-prev-week"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              onClick={() => setCurrentWeek(addWeeks(currentWeek, 1))}
              data-testid="button-next-week"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          {days.map((day) => {
            const dayEvents = getEventsForDay(day);
            const isCurrentDay = isToday(day);
            return (
              <Card key={day.toISOString()} className="overflow-hidden">
                <div
                  className={cn(
                    "p-3 border-b bg-muted/30",
                    isCurrentDay && "bg-primary/10 border-primary"
                  )}
                >
                  <div className={cn("text-sm font-medium", isCurrentDay && "text-primary font-bold")}>
                    {format(day, "EEEE", { locale: ru })}
                  </div>
                  <div className={cn("text-lg font-bold", isCurrentDay && "text-primary")}>
                    {format(day, "d MMMM", { locale: ru })}
                  </div>
                </div>
                <div className="p-2 space-y-2">
                  {dayEvents.length === 0 ? (
                    <div className="text-sm text-muted-foreground text-center py-4">
                      Нет событий
                    </div>
                  ) : (
                    dayEvents.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border-2 p-3 cursor-pointer hover-elevate transition-shadow"
                        style={{
                          borderColor: event.color,
                          backgroundColor: `${event.color}15`,
                        }}
                        onClick={() => onEventClick?.(event)}
                        data-testid={`week-event-${event.id}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-sm mb-1" style={{ color: event.color }}>
                              {event.title}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {event.startTime} - {event.endTime}
                            </div>
                            {event.location && (
                              <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
                                <MapPin className="h-3 w-3 flex-shrink-0" />
                                <span className="truncate">{event.location}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full mt-2"
                    onClick={() => onDateClick?.(day)}
                    data-testid={`week-add-event-${format(day, 'yyyy-MM-dd')}`}
                  >
                    + Добавить событие
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold" data-testid="text-current-week">
          {format(weekStart, "d MMM", { locale: ru })} - {format(weekEnd, "d MMM yyyy", { locale: ru })}
        </h2>
        <div className="flex gap-2">
          <Button
            size="icon"
            variant="outline"
            onClick={() => setCurrentWeek(subWeeks(currentWeek, 1))}
            data-testid="button-prev-week"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            onClick={() => setCurrentWeek(new Date())}
            data-testid="button-this-week"
          >
            Эта неделя
          </Button>
          <Button
            size="icon"
            variant="outline"
            onClick={() => setCurrentWeek(addWeeks(currentWeek, 1))}
            data-testid="button-next-week"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden flex flex-col h-[calc(100vh-300px)] min-h-[600px]">
        {/* Общий контейнер с grid */}
        <div className="relative flex-1 overflow-hidden flex flex-col">
          {/* Заголовок с днями - sticky */}
          <div 
            className="grid border-b shrink-0 sticky top-0 z-10 bg-card"
            style={{ 
              gridTemplateColumns: '80px repeat(7, 1fr)',
              paddingRight: '16px' // Компенсируем ширину скроллбара
            }}
          >
            <div className="p-2 text-sm font-medium text-muted-foreground border-r">Время</div>
            {days.map((day) => {
              const isCurrentDay = isToday(day);
              return (
                <div
                  key={day.toISOString()}
                  className={cn(
                    "p-2 text-center border-r last:border-r-0",
                    isCurrentDay && "bg-accent/50"
                  )}
                  data-testid={`week-header-${format(day, 'yyyy-MM-dd')}`}
                >
                  <div className={cn("text-sm font-medium", isCurrentDay && "text-primary")}>
                    {WEEK_DAYS[(day.getDay() + 6) % 7]}
                  </div>
                  <div className={cn("text-lg font-bold", isCurrentDay && "text-primary")}>
                    {format(day, "d")}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Тело календаря - скроллируемая область */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto overflow-x-hidden"
            style={{ height: `${HOURS_COUNT * HOUR_HEIGHT}px` }}
          >
            <div 
              className="grid relative"
              style={{ gridTemplateColumns: '80px repeat(7, 1fr)' }}
            >
            {/* Колонка времени */}
            <div className="border-r shrink-0">
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="border-b text-xs text-muted-foreground p-1 flex items-start"
                  style={{ height: `${HOUR_HEIGHT}px` }}
                >
                  {hour.toString().padStart(2, "0")}:00
                </div>
              ))}
            </div>

            {/* Колонки дней */}
            {days.map((day) => {
              const dayStr = format(day, "yyyy-MM-dd");
              const isCurrentDay = isToday(day);
              const eventLayouts = dayLayoutsCache.layouts.get(dayStr) || [];
              const timeSlots = dayLayoutsCache.timeSlots.get(dayStr) || new Map();

              return (
                <div
                  key={day.toISOString()}
                  className={cn(
                    "border-r last:border-r-0 relative",
                    isCurrentDay && "bg-accent/10"
                  )}
                  onClick={(e) => handleDayClick(day, e)}
                  data-testid={`week-day-${dayStr}`}
                >
                  {/* Фоновая сетка (горизонтальные линии) */}
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      className="border-b border-border/50"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                    />
                  ))}

                  {/* Индикатор текущего времени */}
                  <CurrentTimeIndicator day={day} />

                  {/* События */}
                  {eventLayouts.map((layout, layoutIndex) => {
                    const { event, top, height, left, width, zIndex, isOvercrowded, isOverflow, hiddenEvents, slotIndex } = layout;
                    // Всегда показываем детали, так как события теперь достаточно большие
                    const showDetails = true;

                    // Индикатор overflow (кнопка для просмотра сгруппированных событий)
                    if (isOverflow && hiddenEvents) {
                      return (
                        <div
                          key={`${dayStr}-overflow-${slotIndex}-${layoutIndex}`}
                          className="absolute rounded border-2 px-2 py-0.5 text-xs cursor-pointer overflow-hidden shadow-md transition-all hover:shadow-lg bg-muted border-muted-foreground/30 hover:bg-muted/80 flex items-center justify-center"
                          style={{
                            top: `${top}px`,
                            height: `${height}px`,
                            left: typeof left === 'number' ? `${left}%` : left,
                            width: typeof width === 'number' ? `${width}%` : width,
                            zIndex: 10, // Уменьшаем z-index, чтобы не перекрывать диалог
                            minHeight: `${OVERFLOW_BUTTON_HEIGHT}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOverflowDialog({
                              day: dayStr,
                              events: hiddenEvents,
                            });
                          }}
                          data-testid={`week-slot-overflow-${dayStr}`}
                        >
                          <div className="flex items-center justify-center h-full font-semibold text-muted-foreground gap-1 text-[10px]">
                            <MoreHorizontal className="h-3 w-3" />
                            <span>+{hiddenEvents.length} еще</span>
                          </div>
                        </div>
                      );
                    }

                    // Обычное событие - улучшенное отображение
                    return (
                      <div
                        key={`${dayStr}-event-${event.id}-slot-${slotIndex}-${layoutIndex}`}
                        className={cn(
                          "absolute rounded border-2 px-2 py-1 text-xs cursor-pointer overflow-hidden shadow-sm transition-all",
                          isOvercrowded && "hover:z-50 hover:shadow-lg",
                          "hover:shadow-md"
                        )}
                        style={{
                          backgroundColor: event.color,
                          borderColor: event.color,
                          color: "#fff",
                          top: `${top}px`,
                          height: `${height}px`,
                          minHeight: height === HOUR_HEIGHT ? `${HOUR_HEIGHT}px` : (height <= COMPACT_EVENT_HEIGHT ? `${COMPACT_EVENT_HEIGHT}px` : `${MIN_EVENT_HEIGHT}px`),
                          left: typeof left === 'number' ? `${left}%` : left,
                          width: typeof width === 'number' ? `${width}%` : width,
                          minWidth: `${MIN_EVENT_WIDTH}%`,
                          zIndex,
                          borderStyle: 'solid',
                          borderWidth: '2px',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEventClick?.(event);
                        }}
                        data-testid={`week-event-${event.id}`}
                      >
                        {/* Компактное отображение для событий в слоте (если есть кнопка) */}
                        {height <= COMPACT_EVENT_HEIGHT ? (
                          <>
                            {/* Название - всегда видно */}
                            <div className="font-semibold truncate leading-tight text-[10px] mb-0.5 bg-black/20 rounded px-1 py-0.5">
                              {event.title}
                            </div>
                            {/* Время - компактно */}
                            <div className="truncate opacity-90 text-[9px] bg-black/20 rounded px-1 py-0.5">
                              {event.startTime} - {event.endTime}
                            </div>
                            {/* Тренер - если помещается */}
                            {event.trainerName && height >= 35 && (
                              <div className="truncate opacity-80 text-[8px] mt-0.5 bg-black/20 rounded px-1 py-0.5">
                                👤 {event.trainerName.split(',')[0]}
                              </div>
                            )}
                          </>
                        ) : height === HOUR_HEIGHT ? (
                          <>
                            {/* Полная высота слота - показываем все детали */}
                            <div className="font-semibold truncate leading-tight mb-0.5 text-[11px] bg-black/20 rounded px-1 py-0.5">
                              {event.title}
                            </div>
                            {event.trainerName && (
                              <div className="flex items-center gap-0.5 mt-0.5 font-medium text-[10px] truncate bg-black/20 rounded px-1 py-0.5">
                                <span className="truncate">👤 {event.trainerName}</span>
                              </div>
                            )}
                            {event.location && (
                              <div className="flex items-center gap-0.5 mt-0.5 font-medium text-[10px] truncate bg-black/20 rounded px-1 py-0.5">
                                <MapPin className="h-2.5 w-2.5 flex-shrink-0" />
                                <span className="truncate">{event.location}</span>
                              </div>
                            )}
                            <div className="truncate opacity-90 text-[10px] mt-0.5 bg-black/20 rounded px-1 py-0.5">
                              {event.startTime} - {event.endTime}
                            </div>
                          </>
                        ) : (
                          <>
                            {/* Название всегда видно */}
                            <div className="font-semibold truncate leading-tight mb-0.5 text-[11px] bg-black/20 rounded px-1 py-0.5">
                              {event.title}
                            </div>
                            
                            {/* Детали для событий достаточной высоты */}
                            {height >= 60 && (
                              <>
                                {event.trainerName && (
                                  <div className="flex items-center gap-0.5 mt-0.5 font-medium text-[10px] truncate bg-black/20 rounded px-1 py-0.5">
                                    <span className="truncate">👤 {event.trainerName}</span>
                                  </div>
                                )}
                                {event.location && (
                                  <div className="flex items-center gap-0.5 mt-0.5 font-medium text-[10px] truncate bg-black/20 rounded px-1 py-0.5">
                                    <MapPin className="h-2.5 w-2.5 flex-shrink-0" />
                                    <span className="truncate">{event.location}</span>
                                  </div>
                                )}
                                <div className="truncate opacity-90 text-[10px] mt-0.5 bg-black/20 rounded px-1 py-0.5">
                                  {event.startTime} - {event.endTime}
                                </div>
                              </>
                            )}
                            {/* Для маленьких событий показываем только время */}
                            {height < 60 && height >= 40 && (
                              <div className="truncate opacity-90 text-[9px] mt-0.5 bg-black/20 rounded px-1 py-0.5">
                                {event.startTime} - {event.endTime}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            </div>
          </div>
        </div>
      </Card>

      {/* Диалог для отображения скрытых событий */}
      <Dialog open={!!overflowDialog} onOpenChange={(open) => !open && setOverflowDialog(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              События {overflowDialog && format(parse(overflowDialog.day, "yyyy-MM-dd", new Date()), "d MMMM yyyy", { locale: ru })}
            </DialogTitle>
            <DialogDescription>
              Все события в этом временном слоте ({overflowDialog?.events.length || 0})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 mt-4">
            {overflowDialog?.events.map((event) => (
              <div
                key={event.id}
                className="rounded-lg border-2 p-3 cursor-pointer hover-elevate transition-shadow"
                style={{
                  borderColor: event.color,
                  backgroundColor: `${event.color}15`,
                }}
                onClick={() => {
                  onEventClick?.(event);
                  setOverflowDialog(null);
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm mb-1" style={{ color: event.color }}>
                      {event.title}
                    </div>
                    <div className="text-xs text-muted-foreground mb-1">
                      {event.startTime} - {event.endTime}
                    </div>
                    {event.trainerName && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                        <span>👤 {event.trainerName}</span>
                      </div>
                    )}
                    {event.location && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3 flex-shrink-0" />
                        <span className="truncate">{event.location}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
