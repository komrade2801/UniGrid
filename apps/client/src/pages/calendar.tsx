import { useState, useMemo } from "react";
import { CalendarView } from "@/components/calendar-view";
import { CreateEventDialog } from "@/components/create-event-dialog";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import type { Event, Location, Activity } from "@shared/schema";
import { format, addDays, startOfWeek, endOfWeek, eachDayOfInterval } from "date-fns";
import type { CalendarEvent } from "@/types/calendar";
import { useUser } from "@/contexts/user-context";
import { useEventsQuery } from "@/hooks/use-events";
import { useActivitiesQuery } from "@/hooks/use-activities";
import {
  getActivityTitle,
  getActivitySchedule,
  getActivityScheduleSlots,
  getActivityColor,
  getActivityLocation,
} from "@/lib/activity-helpers";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { X, Loader2, AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const ROLE_MAP: Record<string, string> = {
  owner: "Иван Иванов",
  admin: "Иван Иванов",
  trainer: "Анна Смирнова",
  parent: "Родитель",
  student: "Мария Петрова",
};

export default function Calendar() {
  const [, setLocation] = useLocation();
  const { userRole } = useUser();
  const [createEventDialogOpen, setCreateEventDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | undefined>(undefined);
  const [selectedLocation, setSelectedLocation] = useState<string>("all");
  const [selectedClass, setSelectedClass] = useState<string>("all");
  // Текущая дата просмотра календаря (обновляется при переходе между месяцами/неделями)
  const [currentViewDate, setCurrentViewDate] = useState<Date>(new Date());

  const participantName = ROLE_MAP[userRole] || "Иван Иванов";
  const canCreateEvents = userRole === "owner" || userRole === "admin";

  // Загружаем тренировки через API
  const { data: activities = [], isLoading: isLoadingActivities, error: activitiesError } = useActivitiesQuery();

  // TODO: Раскомментировать когда появится API
  // const { data: events = [], isLoading: isLoadingEvents, error: eventsError } = useQuery<any[]>({
  //   queryKey: ["/api/events", { participantName }],
  //   queryFn: async () => {
  //     const response = await fetch(`/api/events?participantName=${encodeURIComponent(participantName)}`);
  //     if (!response.ok) {
  //       // Если ошибка, возвращаем пустой массив вместо выброса ошибки
  //       if (response.status === 404 || response.status >= 500) {
  //         return [];
  //       }
  //       throw new Error("Failed to fetch events");
  //     }
  //     return response.json();
  //   },
  //   retry: 1,
  //   refetchOnWindowFocus: false,
  // });

  // Диапазон дат для загрузки событий
  // Используем 60 дней вперед от текущей даты просмотра, чтобы покрыть период генерации событий планировщиком (30 дней)
  // и иметь запас для отображения событий при создании новых активностей
  // Диапазон динамически обновляется при переходе между месяцами/неделями
  const dateRange = useMemo(() => {
    // Используем currentViewDate вместо сегодняшней даты для динамического обновления
    const viewDate = currentViewDate;
    const rangeStart = addDays(startOfWeek(viewDate, { weekStartsOn: 1 }), -7);
    // Увеличиваем диапазон до 60 дней вперед от даты просмотра
    const rangeEnd = addDays(viewDate, 60);
    return {
      start: rangeStart.toISOString(),
      end: rangeEnd.toISOString(),
    };
  }, [currentViewDate]); // Зависимость от currentViewDate - диапазон обновляется при изменении даты просмотра

  const { data: events = [], isLoading: isLoadingEvents, error: eventsError } = useEventsQuery(dateRange);

  const { data: locations = [], isLoading: isLoadingLocations, error: locationsError } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
    retry: 1,
    refetchOnWindowFocus: false,
  });

  // Фильтруем тренировки для выпадающего списка на основе выбранной локации
  const filteredActivitiesForSelect = useMemo(() => {
    if (selectedLocation === "all") {
      return activities;
    }
    return activities.filter((activity: Activity) => 
      activity.defaultLocationId === selectedLocation
    );
  }, [activities, selectedLocation]);

  // Фильтруем локации для выпадающего списка на основе выбранной тренировки
  const filteredLocationsForSelect = useMemo(() => {
    if (selectedClass === "all") {
      return locations;
    }
    const selectedActivity = activities.find((a: Activity) => a.id === selectedClass);
    if (!selectedActivity?.defaultLocationId) {
      return locations;
    }
    // Показываем только локацию выбранной тренировки
    return locations.filter((loc: Location) => loc.id === selectedActivity.defaultLocationId);
  }, [locations, activities, selectedClass]);

  const isLoading = isLoadingActivities || isLoadingEvents || isLoadingLocations;
  const hasError = activitiesError || eventsError || locationsError;

  // Функция для сравнения массивов (используется для определения замены тренера)
  const arraysEqual = (a: string[], b: string[]): boolean => {
    if (a.length !== b.length) return false;
    const sortedA = [...a].sort();
    const sortedB = [...b].sort();
    return sortedA.every((val, idx) => val === sortedB[idx]);
  };

  const generateCalendarEvents = (): CalendarEvent[] => {
    const today = new Date();
    const weekStart = startOfWeek(today, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start: addDays(weekStart, -7), end: addDays(weekEnd, 14) });

    let filteredActivities = activities;
    if (selectedLocation !== "all") {
      filteredActivities = filteredActivities.filter((activity: Activity) => {
        return activity.defaultLocationId === selectedLocation;
      });
    }
    if (selectedClass !== "all") {
      filteredActivities = filteredActivities.filter((activity: Activity) => activity.id === selectedClass);
    }

    const calendarEvents: CalendarEvent[] = [];

    filteredActivities.forEach((activity: Activity) => {
      const scheduleConfig = activity.scheduleConfig as any;
      
      // Пропускаем тренировки с RRULE - для них события уже генерируются в БД
      // и отображаются как реальные события (ниже в коде)
      if (scheduleConfig?.rrule) {
        return; // Пропускаем эту тренировку
      }
      
      // Показываем события из расписания только для тренировок без RRULE (старый формат)
      const scheduleSlots = getActivityScheduleSlots(activity);
      scheduleSlots.forEach((slot) => {
        days.forEach((day) => {
          if (day.getDay() === slot.dayOfWeek) {
            calendarEvents.push({
              id: `${activity.id}-${format(day, "yyyy-MM-dd")}`,
              title: getActivityTitle(activity),
              date: format(day, "yyyy-MM-dd"),
              startTime: slot.startTime,
              endTime: slot.endTime,
              color: getActivityColor(activity),
              classId: activity.id,
              location: getActivityLocation(activity, locations) || undefined,
            });
          }
        });
      });
    });

    let filteredEvents = events;
    if (selectedLocation !== "all") {
      filteredEvents = filteredEvents.filter(evt => evt.locationId === selectedLocation);
    }
    
    // Фильтруем события по activityId (тренировки)
    if (selectedClass !== "all") {
      filteredEvents = filteredEvents.filter(evt => evt.activityId === selectedClass);
    }

    // Используем Set для отслеживания уже добавленных событий и предотвращения дубликатов
    const addedEventIds = new Set<string>();
    
    filteredEvents.forEach((event: any) => {
      // Пропускаем дубликаты
      if (addedEventIds.has(event.id)) {
        return;
      }
      addedEventIds.add(event.id);
      
      const locName = locations.find((l) => l.id === event.locationId)?.name || undefined;
      const hasEventStaff = Array.isArray(event.eventStaff) && event.eventStaff.length > 0;
      
      // Определяем цвет: сначала из event.materials.color, затем из activity.materials.color, затем дефолтный
      let color = "#6366f1"; // Дефолтный цвет
      if (event.materials?.color) {
        color = event.materials.color;
      } else if (event.activityId) {
        // Для тренировочных событий берем цвет из activity
        const activity = activities.find((a: Activity) => a.id === event.activityId);
        if (activity) {
          const activityColor = (activity.materials as any)?.color;
          if (activityColor) {
            color = activityColor;
          }
        }
      }
      
      // Определяем, есть ли замена тренера
      // Правильная логика определения замены:
      // Замена = есть ручное назначение (не автоматическое) ИЛИ тренеры отличаются от activity
      const isReplacement = hasEventStaff && (
        // Есть ручное назначение (не автоматическое)
        event.eventStaff.some((s: any) => s.isAutoAssigned === false) ||
        // Или тренеры в eventStaff отличаются от тренеров в activity
        (event.trainerInfo?.eventStaff && event.trainerInfo?.fromActivity &&
          !arraysEqual(
            event.trainerInfo.eventStaff.map((t: any) => t.memberId),
            event.trainerInfo.fromActivity.map((t: any) => t.memberId)
          ))
      );
      
      // Получаем имена тренеров из trainerInfo
      let trainerNames: string[] = [];
      let trainerName: string | undefined;
      
      if (event.trainerInfo) {
        if (event.trainerInfo.eventStaff && event.trainerInfo.eventStaff.length > 0) {
          trainerNames = event.trainerInfo.eventStaff.map((t: any) => t.name);
          trainerName = trainerNames.join(", ");
        } else if (event.trainerInfo.fromActivity && event.trainerInfo.fromActivity.length > 0) {
          trainerNames = event.trainerInfo.fromActivity.map((t: any) => t.name);
          trainerName = trainerNames.join(", ");
        }
      }
      
      // Обрабатываем startTime и endTime как строки (приходят с API) или Date (тип из схемы)
      const startTimeValue = typeof event.startTime === 'string' ? event.startTime : event.startTime.toISOString();
      const endTimeValue = event.endTime ? (typeof event.endTime === 'string' ? event.endTime : event.endTime.toISOString()) : null;
      const startDate = new Date(startTimeValue);
      const endDate = endTimeValue ? new Date(endTimeValue) : null;
      
      const attendanceCount = typeof (event as any).attendanceCount === "number" ? (event as any).attendanceCount : undefined;
      calendarEvents.push({
        id: event.id,
        title: event.title,
        date: format(startDate, "yyyy-MM-dd"),
        startTime: format(startDate, "HH:mm"),
        endTime: endDate ? format(endDate, "HH:mm") : "",
        color,
        eventId: event.id,
        location: locName,
        hasStaffOverride: hasEventStaff,
        isReplacement,
        trainerName,
        trainerNames,
        studentsCount: attendanceCount,
      });
    });

    return calendarEvents;
  };

  const calendarEvents = useMemo(() => generateCalendarEvents(), [activities, events, selectedLocation, selectedClass, locations]);

  const handleEventClick = (event: CalendarEvent) => {
    if (event.eventId) {
      setLocation(`/events/${event.eventId}`);
    } else if (event.classId) {
      setLocation(`/activities/${event.classId}`);
    }
  };

  const handleDateClick = (date: Date, hour?: number) => {
    if (canCreateEvents) {
      setSelectedDate(date);
      setSelectedHour(hour);
      setCreateEventDialogOpen(true);
    }
  };

  const handleActivityClick = (activity: Activity) => {
    console.log("Activity clicked:", activity);
    // TODO: Navigate to activity detail page when implemented
  };

  const hasActiveFilters = selectedLocation !== "all" || selectedClass !== "all";

  const clearFilters = () => {
    setSelectedLocation("all");
    setSelectedClass("all");
  };

  // Обработчики изменения фильтров с синхронизацией
  const handleLocationChange = (locationId: string) => {
    setSelectedLocation(locationId);
    
    // Если выбрана тренировка, которая не в выбранной локации, сбросить фильтр тренировки
    if (locationId !== "all" && selectedClass !== "all") {
      const selectedActivity = activities.find((a: Activity) => a.id === selectedClass);
      if (selectedActivity?.defaultLocationId !== locationId) {
        setSelectedClass("all");
      }
    }
  };

  const handleClassChange = (classId: string) => {
    setSelectedClass(classId);
    
    // Если выбрана тренировка, установить фильтр локации на локацию этой тренировки
    if (classId !== "all") {
      const selectedActivity = activities.find((a: Activity) => a.id === classId);
      if (selectedActivity?.defaultLocationId) {
        setSelectedLocation(selectedActivity.defaultLocationId);
      }
    }
  };

  // Показываем индикатор загрузки только при первой загрузке
  if (isLoading && activities.length === 0 && events.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Загрузка календаря...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold" data-testid="text-calendar-title">Расписание событий</h1>
        <p className="text-muted-foreground mt-1 text-sm sm:text-base">
          {canCreateEvents 
            ? "Календарь с запланированными событиями. Нажмите на пустую ячейку для создания события."
            : "Календарь с запланированными событиями"
          }
        </p>
      </div>

      {/* Показываем предупреждение об ошибках, но не блокируем работу календаря */}
      {hasError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Предупреждение</AlertTitle>
          <AlertDescription>
            Некоторые данные не удалось загрузить. Календарь отображается с доступной информацией.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="flex-1 w-full sm:min-w-[200px] space-y-2">
              <Label htmlFor="filter-location">Фильтр по локации</Label>
              <Select value={selectedLocation} onValueChange={handleLocationChange}>
                <SelectTrigger id="filter-location" data-testid="select-filter-location">
                  <SelectValue placeholder="Все локации" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все локации</SelectItem>
                  {filteredLocationsForSelect.map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1 w-full sm:min-w-[200px] space-y-2">
              <Label htmlFor="filter-class">Фильтр по тренировке</Label>
              <Select value={selectedClass} onValueChange={handleClassChange}>
                <SelectTrigger id="filter-class" data-testid="select-filter-class">
                  <SelectValue placeholder="Все тренировки" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все тренировки</SelectItem>
                  {filteredActivitiesForSelect.map((activity: Activity) => (
                    <SelectItem key={activity.id} value={activity.id}>
                      {getActivityTitle(activity)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {hasActiveFilters && (
              <Button
                variant="outline"
                onClick={clearFilters}
                data-testid="button-clear-filters"
                className="w-full sm:w-auto"
              >
                <X className="h-4 w-4 mr-2" />
                Сбросить фильтры
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <CalendarView
        events={calendarEvents}
        groups={activities}
        userRole={userRole}
        onEventClick={handleEventClick}
        onDateClick={handleDateClick}
        onGroupClick={handleActivityClick}
        onViewDateChange={setCurrentViewDate}
        initialDate={currentViewDate}
      />

      {canCreateEvents && (
        <CreateEventDialog
          open={createEventDialogOpen}
          onOpenChange={setCreateEventDialogOpen}
          selectedDate={selectedDate}
          selectedHour={selectedHour}
        />
      )}
    </div>
  );
}
