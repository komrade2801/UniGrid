import { useState } from "react";
import { MonthCalendar } from "./month-calendar";
import { WeekCalendar } from "./week-calendar";
import { DayCalendar } from "./day-calendar";
import { GanttSchedule } from "./gantt-schedule";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, CalendarDays, CalendarClock, LayoutGrid } from "lucide-react";
import type { CalendarEvent } from "@/types/calendar";
import type { Activity } from "@shared/schema";

interface CalendarViewProps {
  events: CalendarEvent[];
  groups?: Activity[]; // Для обратной совместимости, но не используется в GanttSchedule
  userRole?: string;
  onEventClick?: (event: CalendarEvent) => void;
  onDateClick?: (date: Date, hour?: number) => void;
  onGroupClick?: (group: Activity) => void; // Для обратной совместимости
  onViewDateChange?: (date: Date) => void; // Колбэк для обновления текущей даты просмотра
  initialDate?: Date; // Начальная дата для синхронизации
}

export function CalendarView({ events, groups = [], userRole, onEventClick, onDateClick, onGroupClick, onViewDateChange, initialDate }: CalendarViewProps) {
  const [view, setView] = useState<"day" | "week" | "month" | "gantt">("week");
  const canViewGantt = userRole === "owner" || userRole === "admin";

  return (
    <div className="space-y-4">
      <Tabs value={view} onValueChange={(v) => setView(v as "day" | "week" | "month" | "gantt")}>
        <div className="relative">
          <TabsList className="overflow-x-auto sm:overflow-visible w-full sm:w-auto pr-4 sm:pr-0">
            <TabsTrigger value="day" data-testid="tab-day-view" className="sm:mr-2 flex-shrink-0">
              <CalendarClock className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">День</span>
            </TabsTrigger>
            <TabsTrigger value="week" data-testid="tab-week-view" className="sm:mr-2 flex-shrink-0">
              <CalendarDays className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Неделя</span>
            </TabsTrigger>
            <TabsTrigger value="month" data-testid="tab-month-view" className="sm:mr-2 flex-shrink-0">
              <Calendar className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Месяц</span>
            </TabsTrigger>
            {canViewGantt && (
              <TabsTrigger value="gantt" data-testid="tab-gantt-view" className="flex-shrink-0 sm:mr-2">
                <LayoutGrid className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">По локациям</span>
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        <TabsContent value="day" className="mt-4">
          <DayCalendar
            events={events}
            onEventClick={onEventClick}
            onDateClick={onDateClick}
            onViewDateChange={onViewDateChange}
            initialDate={initialDate}
          />
        </TabsContent>

        <TabsContent value="week" className="mt-4">
          <WeekCalendar
            events={events}
            onEventClick={onEventClick}
            onDateClick={onDateClick}
            onViewDateChange={onViewDateChange}
            initialDate={initialDate}
          />
        </TabsContent>

        <TabsContent value="month" className="mt-4">
          <MonthCalendar
            events={events}
            onEventClick={onEventClick}
            onDateClick={onDateClick}
            onViewDateChange={onViewDateChange}
            initialDate={initialDate}
          />
        </TabsContent>

        {canViewGantt && (
          <TabsContent value="gantt" className="mt-4">
            <GanttSchedule
              events={events}
              onEventClick={onEventClick}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
