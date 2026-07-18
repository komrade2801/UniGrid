import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock, MapPin, User } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEventsQuery } from "@/hooks/use-events";
import { useCohortsQuery } from "@/hooks/use-cohorts";
import { useRole } from "@/hooks/use-permissions";
import { ParticipantLink } from "@/components/participant-link";
import { format, startOfWeek, endOfWeek, eachDayOfInterval, isSameDay, parseISO } from "date-fns";
import { ru } from "date-fns/locale/ru";
import type { Event } from "@shared/schema";

interface ScheduleEvent {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  locationName?: string;
  trainerInfo?: {
    eventStaff?: Array<{ name: string; role: string }>;
    fromActivity?: Array<{ name: string; role: string }>;
  };
  color?: string;
}

export default function Schedule() {
  const role = useRole();
  const [, navigate] = useLocation();
  const [selectedCohortId, setSelectedCohortId] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"today" | "week">("today");

  // Загружаем когорты для фильтрации (для родителя)
  const { data: cohorts = [] } = useCohortsQuery();

  // Определяем диапазон дат
  const dateRange = useMemo(() => {
    const today = new Date();
    const startDate = new Date(today);
    const endDate = new Date(today);

    if (role === "trainer") {
      // Для тренера: последние 4 недели и следующие 4 недели
      startDate.setDate(startDate.getDate() - 28);
      endDate.setDate(endDate.getDate() + 28);
    } else {
      // Для родителя: текущая неделя + следующая неделя
      startDate.setDate(startDate.getDate() - 7);
      endDate.setDate(endDate.getDate() + 14);
    }

    return {
      start: startDate.toISOString(),
      end: endDate.toISOString(),
    };
  }, [role]);

  // Фильтры для запроса событий
  const eventFilters = useMemo(() => {
    const filters: { start: string; end: string; participantGroupId?: string } = {
      start: dateRange.start,
      end: dateRange.end,
    };

    // Для родителя: фильтрация по когорте, если выбрана
    if (role === "parent" && selectedCohortId !== "all") {
      filters.participantGroupId = selectedCohortId;
    }

    return filters;
  }, [dateRange, role, selectedCohortId]);

  // Загружаем события
  const { data: events = [], isLoading } = useEventsQuery(eventFilters);

  // Преобразуем события в удобный формат
  const scheduleEvents = useMemo(() => {
    return events.map((event: Event & { locationName?: string; trainerInfo?: any }): ScheduleEvent => ({
      id: event.id,
      title: event.title,
      startTime: event.startTime,
      endTime: event.endTime,
      locationName: event.locationName,
      trainerInfo: event.trainerInfo,
      color: (event.materials as any)?.color,
    }));
  }, [events]);

  // Получаем события на сегодня
  const todayEvents = useMemo(() => {
    const today = new Date();
    return scheduleEvents.filter((event) => {
      const eventDate = parseISO(event.startTime);
      return isSameDay(eventDate, today);
    });
  }, [scheduleEvents]);

  // Получаем события на неделю
  const weekEvents = useMemo(() => {
    const today = new Date();
    const weekStart = startOfWeek(today, { locale: ru });
    const weekEnd = endOfWeek(today, { locale: ru });
    const weekDays = eachDayOfInterval({ start: weekStart, end: weekEnd });

    return weekDays.map((day) => {
      const dayEvents = scheduleEvents.filter((event) => {
        const eventDate = parseISO(event.startTime);
        return isSameDay(eventDate, day);
      });

      return {
        day,
        dayName: format(day, "EEEE", { locale: ru }),
        dayDate: format(day, "d MMMM", { locale: ru }),
        events: dayEvents,
      };
    });
  }, [scheduleEvents]);

  // Статистика
  const stats = useMemo(() => {
    const today = new Date();
    const weekStart = startOfWeek(today, { locale: ru });
    const weekEnd = endOfWeek(today, { locale: ru });

    const weekEventsList = scheduleEvents.filter((event) => {
      const eventDate = parseISO(event.startTime);
      return eventDate >= weekStart && eventDate <= weekEnd;
    });

    const nextEvent = scheduleEvents
      .filter((event) => {
        const eventDate = parseISO(event.startTime);
        return eventDate >= today;
      })
      .sort((a, b) => parseISO(a.startTime).getTime() - parseISO(b.startTime).getTime())[0];

    return {
      weekCount: weekEventsList.length,
      todayCount: todayEvents.length,
      nextEvent,
    };
  }, [scheduleEvents, todayEvents]);

  // Получаем имя тренера из события
  const getTrainerName = (event: ScheduleEvent): string | null => {
    if (event.trainerInfo?.eventStaff && event.trainerInfo.eventStaff.length > 0) {
      return event.trainerInfo.eventStaff[0].name;
    }
    if (event.trainerInfo?.fromActivity && event.trainerInfo.fromActivity.length > 0) {
      return event.trainerInfo.fromActivity[0].name;
    }
    return null;
  };

  // Форматируем время
  const formatTime = (timeString: string): string => {
    const date = parseISO(timeString);
    return format(date, "HH:mm");
  };

  // Получаем заголовок страницы
  const getPageTitle = () => {
    switch (role) {
      case "parent":
        return "Расписание занятий";
      case "trainer":
        return "Моё расписание";
      default:
        return "Расписание";
    }
  };

  // Получаем описание страницы
  const getPageDescription = () => {
    switch (role) {
      case "parent":
        return "Расписание занятий ваших детей";
      case "trainer":
        return "Просмотр расписания занятий на неделю";
      default:
        return "Просмотр расписания";
    }
  };

  // Фильтруем когорты для родителя (только когорты с учениками)
  const availableCohorts = useMemo(() => {
    if (role !== "parent") return [];
    return cohorts.filter((cohort) => cohort.type === "students" || cohort.type === "mixed");
  }, [cohorts, role]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{getPageTitle()}</h1>
          <p className="text-muted-foreground">{getPageDescription()}</p>
        </div>
        {role === "parent" && availableCohorts.length > 0 && (
          <Select value={selectedCohortId} onValueChange={setSelectedCohortId}>
            <SelectTrigger className="w-[250px]">
              <SelectValue placeholder="Все когорты" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все когорты</SelectItem>
              {availableCohorts.map((cohort) => (
                <SelectItem key={cohort.id} value={cohort.id}>
                  {cohort.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "today" | "week")}>
        <TabsList>
          <TabsTrigger value="today" data-testid="tab-today">
            Сегодня
          </TabsTrigger>
          <TabsTrigger value="week" data-testid="tab-week">
            Неделя
          </TabsTrigger>
        </TabsList>

        <TabsContent value="today" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>{format(new Date(), "EEEE, d MMMM", { locale: ru })}</CardTitle>
              <CardDescription>Сегодня</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>Загрузка...</p>
                </div>
              ) : todayEvents.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>На сегодня занятий не запланировано</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {todayEvents.map((event) => {
                    const trainerName = getTrainerName(event);
                    return (
                      <div
                        key={event.id}
                        className="rounded-lg border p-4 hover:bg-accent cursor-pointer transition-colors"
                        data-testid={`event-${event.id}`}
                        onClick={() => navigate(`/events/${event.id}`)}
                        style={{
                          borderLeft: event.color ? `4px solid ${event.color}` : undefined,
                        }}
                      >
                        <div className="flex items-start justify-between">
                          <div className="space-y-2 flex-1">
                            <h4 className="font-semibold">{event.title}</h4>
                            <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                              <div className="flex items-center gap-1">
                                <Clock className="h-4 w-4" />
                                {formatTime(event.startTime)} - {formatTime(event.endTime)}
                              </div>
                              {event.locationName && (
                                <div className="flex items-center gap-1">
                                  <MapPin className="h-4 w-4" />
                                  {event.locationName}
                                </div>
                              )}
                              {trainerName && (
                                <div className="flex items-center gap-1">
                                  <User className="h-4 w-4" />
                                  <ParticipantLink name={trainerName} asText />
                                </div>
                              )}
                            </div>
                          </div>
                          <Badge variant="default">Запланировано</Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="week" className="mt-6">
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>Загрузка...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {weekEvents.map((dayData) => (
                <Card key={dayData.day.toISOString()} data-testid={`day-${dayData.dayName}`}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-lg capitalize">{dayData.dayName}</CardTitle>
                        <CardDescription>{dayData.dayDate}</CardDescription>
                      </div>
                      <Badge variant="secondary">{dayData.events.length} занятий</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {dayData.events.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-4">Выходной день</p>
                    ) : (
                      <div className="space-y-2">
                        {dayData.events.map((event) => {
                          const trainerName = getTrainerName(event);
                          return (
                            <div
                              key={event.id}
                              className="rounded-lg border p-3 hover:bg-accent cursor-pointer transition-colors"
                              onClick={() => navigate(`/events/${event.id}`)}
                              style={{
                                borderLeft: event.color ? `4px solid ${event.color}` : undefined,
                              }}
                            >
                              <div className="flex items-start justify-between">
                                <div className="space-y-1">
                                  <p className="font-medium text-sm">{event.title}</p>
                                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                                    <span className="flex items-center gap-1">
                                      <Clock className="h-3 w-3" />
                                      {formatTime(event.startTime)} - {formatTime(event.endTime)}
                                    </span>
                                    {event.locationName && (
                                      <span className="flex items-center gap-1">
                                        <MapPin className="h-3 w-3" />
                                        {event.locationName}
                                      </span>
                                    )}
                                    {trainerName && (
                                      <span className="flex items-center gap-1">
                                        <User className="h-3 w-3" />
                                        <ParticipantLink name={trainerName} asText />
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Статистика */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              {role === "parent" ? "Занятий на неделе" : "Занятий на неделе"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.weekCount}</div>
          </CardContent>
        </Card>
        {role === "parent" ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium">Занятий сегодня</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.todayCount}</div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium">Рабочих дней</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {weekEvents.filter((day) => day.events.length > 0).length}
              </div>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              {role === "parent" ? "Следующее занятие" : "Следующее занятие"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {stats.nextEvent ? (
              <div className="text-sm font-medium">
                {format(parseISO(stats.nextEvent.startTime), "d MMMM в HH:mm", { locale: ru })}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">Нет запланированных занятий</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
