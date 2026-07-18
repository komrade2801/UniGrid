import { useState, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { format, parse, parseISO, getDay, startOfWeek, endOfWeek, eachDayOfInterval, addDays } from "date-fns";
import type { Event, Location } from "@shared/schema";
import { useQuery } from "@tanstack/react-query";
import type { CalendarEvent } from "@/types/calendar";

interface GanttScheduleProps {
  events: CalendarEvent[];
  onEventClick?: (event: CalendarEvent) => void;
}

const DAYS_OF_WEEK = [
  { value: 1, label: "Понедельник" },
  { value: 2, label: "Вторник" },
  { value: 3, label: "Среда" },
  { value: 4, label: "Четверг" },
  { value: 5, label: "Пятница" },
  { value: 6, label: "Суббота" },
  { value: 0, label: "Воскресенье" },
];

interface EventWithPosition extends CalendarEvent {
  left: number;
  width: number;
  row: number;
  startHour: number;
  endHour: number;
}

export function GanttSchedule({ events, onEventClick }: GanttScheduleProps) {
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const isMobile = useIsMobile();

  // Фильтруем события по выбранному дню недели
  const filteredEvents = useMemo(() => {
    return events.filter(event => {
      // Парсим дату события
      const eventDate = new Date(`${event.date}T${event.startTime}`);
      const dayOfWeek = getDay(eventDate); // 0 = воскресенье, 1 = понедельник, ...
      
      // Преобразуем в формат компонента (1 = понедельник, 0 = воскресенье)
      const normalizedDay = dayOfWeek === 0 ? 0 : dayOfWeek;
      
      return normalizedDay === selectedDay && event.location;
    });
  }, [events, selectedDay]);

  const { timeRange, hours } = useMemo(() => {
    if (filteredEvents.length === 0) {
      return { timeRange: { start: 6, end: 22 }, hours: [] };
    }

    let minHour = 24;
    let maxHour = 0;

    filteredEvents.forEach(event => {
      const startTime = parse(event.startTime, "HH:mm", new Date());
      const endTime = event.endTime ? parse(event.endTime, "HH:mm", new Date()) : null;
      
      const startHour = startTime.getHours() + startTime.getMinutes() / 60;
      const endHour = endTime 
        ? endTime.getHours() + endTime.getMinutes() / 60
        : startHour + 1; // По умолчанию 1 час, если endTime не указан

      minHour = Math.min(minHour, Math.floor(startHour));
      maxHour = Math.max(maxHour, Math.ceil(endHour));
    });

    minHour = Math.max(0, minHour - 1);
    maxHour = Math.min(24, maxHour + 1);

    const hourCount = maxHour - minHour;
    const hoursList = Array.from({ length: hourCount }, (_, i) => minHour + i);

    return { 
      timeRange: { start: minHour, end: maxHour }, 
      hours: hoursList 
    };
  }, [filteredEvents]);

  const locationNames = useMemo(() => {
    const locationSet = new Set<string>();
    filteredEvents.forEach(event => {
      if (event.location) {
        locationSet.add(event.location);
      }
    });
    return Array.from(locationSet).sort();
  }, [filteredEvents]);

  const eventsByLocation = useMemo(() => {
    const result: Record<string, EventWithPosition[]> = {};

    locationNames.forEach(location => {
      const locationEvents = filteredEvents.filter(e => e.location === location);
      
      const eventsWithTime = locationEvents.map(event => {
        const startTime = parse(event.startTime, "HH:mm", new Date());
        const endTime = event.endTime ? parse(event.endTime, "HH:mm", new Date()) : null;
        
        const startHour = startTime.getHours() + startTime.getMinutes() / 60;
        const endHour = endTime 
          ? endTime.getHours() + endTime.getMinutes() / 60
          : startHour + 1; // По умолчанию 1 час
        
        const totalRange = timeRange.end - timeRange.start;
        const left = ((startHour - timeRange.start) / totalRange) * 100;
        const width = ((endHour - startHour) / totalRange) * 100;

        return {
          ...event,
          startHour,
          endHour,
          left: Math.max(0, Math.min(100, left)),
          width: Math.max(0, Math.min(100, width)),
          row: 0
        };
      });

      eventsWithTime.sort((a, b) => a.startHour - b.startHour);

      const rows: Array<{ end: number }> = [];
      eventsWithTime.forEach(event => {
        let assignedRow = -1;
        
        for (let i = 0; i < rows.length; i++) {
          if (rows[i].end <= event.startHour) {
            assignedRow = i;
            rows[i].end = event.endHour;
            break;
          }
        }
        
        if (assignedRow === -1) {
          rows.push({ end: event.endHour });
          assignedRow = rows.length - 1;
        }
        
        event.row = assignedRow;
      });

      result[location] = eventsWithTime;
    });

    return result;
  }, [locationNames, filteredEvents, timeRange]);

  const getRowHeight = (location: string) => {
    const events = eventsByLocation[location] || [];
    const maxRow = Math.max(0, ...events.map(e => e.row));
    return Math.max(64, (maxRow + 1) * 56);
  };

  if (isMobile) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 w-full sm:max-w-xs space-y-2">
            <Label htmlFor="day-selector">День недели</Label>
            <Select value={selectedDay.toString()} onValueChange={(v) => setSelectedDay(Number(v))}>
              <SelectTrigger id="day-selector" data-testid="select-day-of-week">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAYS_OF_WEEK.map(day => (
                  <SelectItem key={day.value} value={day.value.toString()}>
                    {day.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="text-sm text-muted-foreground">
            {filteredEvents.length} {filteredEvents.length === 1 ? "событие" : "событий"} в этот день
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <Card>
            <div className="p-8 text-center text-muted-foreground">
              Нет событий для выбранного дня недели
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredEvents.map((event) => (
              <Card
                key={event.id}
                className="p-4 cursor-pointer hover-elevate transition-shadow"
                onClick={() => onEventClick?.(event)}
                data-testid={`gantt-event-${event.id}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-4 h-4 rounded-full flex-shrink-0 mt-1"
                    style={{
                      backgroundColor: event.color || "#6366f1",
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm mb-1" style={{ color: event.color || "#6366f1" }}>
                      {event.title}
                    </div>
                    <div className="text-xs text-muted-foreground mb-1">
                      {event.startTime} - {event.endTime || "—"}
                    </div>
                    {event.location && (
                      <div className="text-xs text-muted-foreground">
                        {event.location}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="flex-1 max-w-xs space-y-2">
          <Label htmlFor="day-selector">День недели</Label>
          <Select value={selectedDay.toString()} onValueChange={(v) => setSelectedDay(Number(v))}>
            <SelectTrigger id="day-selector" data-testid="select-day-of-week">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAYS_OF_WEEK.map(day => (
                <SelectItem key={day.value} value={day.value.toString()}>
                  {day.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="text-sm text-muted-foreground">
          {filteredEvents.length} {filteredEvents.length === 1 ? "событие" : "событий"} в этот день
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <div className="min-w-[800px] sm:min-w-0">
            <div className="grid grid-cols-[150px_1fr] border-b sticky top-0 bg-background z-10">
              <div className="p-3 text-sm font-medium text-muted-foreground border-r">
                Локация
              </div>
              <div className="grid" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
                {hours.map(hour => (
                  <div
                    key={hour}
                    className="p-2 text-center text-xs font-medium text-muted-foreground border-r last:border-r-0"
                  >
                    {hour}:00
                  </div>
                ))}
              </div>
            </div>

            {locationNames.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">
                Нет событий для выбранного дня недели
              </div>
            ) : (
              locationNames.map((location, idx) => {
                const locationEvents = eventsByLocation[location] || [];
                const rowHeight = getRowHeight(location);
                
                return (
                  <div
                    key={location}
                    className={cn(
                      "grid grid-cols-[150px_1fr] border-b last:border-b-0",
                      idx % 2 === 0 && "bg-accent/20"
                    )}
                  >
                    <div className="p-3 text-sm font-medium border-r flex items-center">
                      {location}
                    </div>
                    <div className="relative" style={{ height: `${rowHeight}px` }}>
                      <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
                        {hours.map(hour => (
                          <div key={hour} className="border-r last:border-r-0" />
                        ))}
                      </div>

                      {locationEvents.map(event => (
                        <div
                          key={event.id}
                          className="absolute rounded px-2 py-1 cursor-pointer shadow-sm border-2 transition-opacity hover:opacity-80 flex items-center"
                          style={{
                            left: `${event.left}%`,
                            width: `${event.width}%`,
                            top: `${event.row * 56 + 4}px`,
                            height: '48px',
                            backgroundColor: event.color || "#6366f1",
                            borderColor: event.color || "#6366f1",
                            color: "#fff",
                          }}
                          onClick={() => onEventClick?.(event)}
                          data-testid={`gantt-event-${event.id}`}
                        >
                          <div className="font-semibold text-sm truncate bg-black/20 rounded px-1 py-0.5">
                            {event.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Card>

      {filteredEvents.length > 0 && (
        <Card>
          <div className="p-4">
            <div className="text-sm font-medium text-muted-foreground mb-3">Легенда</div>
            <div className="flex flex-wrap gap-3">
              {filteredEvents.map(event => (
                <div key={event.id} className="flex items-center gap-2" data-testid={`legend-${event.id}`}>
                  <div 
                    className="w-4 h-4 rounded border-2" 
                    style={{ 
                      backgroundColor: event.color || "#6366f1",
                      borderColor: event.color || "#6366f1"
                    }}
                  />
                  <span className="text-sm">{event.title}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
