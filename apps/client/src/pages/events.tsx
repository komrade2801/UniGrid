import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Calendar, Clock, Users, Search, MapPin, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { format, isPast, parseISO, isToday, startOfDay } from "date-fns";
import { ru } from "date-fns/locale";
import { useToast } from "@/hooks/use-toast";
import { useEventsQuery } from "@/hooks/use-events";
import { useActivitiesQuery } from "@/hooks/use-activities";
import { useQuery } from "@tanstack/react-query";
import { CreateEventDialog } from "@/components/create-event-dialog";
import { PermissionGate } from "@/components/permission-gate";
import { useCan, useRole } from "@/hooks/use-permissions";
import type { Event, Activity, Location } from "@shared/schema";
import { getActivityTitle, getActivityLocation } from "@/lib/activity-helpers";

const WEEK_DAYS = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];

type EventCard = {
  id: string;
  eventId: string;
  title: string;
  date: string;
  time: string;
  location: string;
  activityId: string | null;
  activityName?: string;
  trainerName?: string;
  status: "scheduled" | "ongoing" | "completed";
  isToday?: boolean;
  startTime: Date; // Для сортировки по дате
};

function transformEventToCard(event: Event, activities: Activity[], locations: Location[] = []): EventCard {
  // Обрабатываем startTime и endTime как строки (приходят с API) или Date (тип из схемы)
  const startTimeStr = typeof event.startTime === 'string' ? event.startTime : event.startTime.toISOString();
  const endTimeStr = event.endTime ? (typeof event.endTime === 'string' ? event.endTime : event.endTime.toISOString()) : null;
  
  const eventDate = parseISO(startTimeStr);
  const endDate = endTimeStr ? parseISO(endTimeStr) : null;
  
  const dateStr = format(eventDate, "d MMMM yyyy", { locale: ru });
  const timeStr = endDate 
    ? `${format(eventDate, "HH:mm")} - ${format(endDate, "HH:mm")}`
    : format(eventDate, "HH:mm");
  
  const now = new Date();
  const isEventPast = endDate ? isPast(endDate) : isPast(eventDate);
  const isEventOngoing = eventDate <= now && (!endDate || endDate >= now);
  const isEventToday = isToday(eventDate);
  
  let status: "scheduled" | "ongoing" | "completed" = "scheduled";
  if (isEventPast) {
    status = "completed";
  } else if (isEventOngoing) {
    status = "ongoing";
  }

  const activity = event.activityId 
    ? activities.find((a: Activity) => a.id === event.activityId)
    : null;

  const eventWithExtras = event as any;
  
  // Получаем название локации из массива локаций или из eventWithExtras.locationName
  const locationName = eventWithExtras.locationName 
    || (event.locationId ? locations.find(l => l.id === event.locationId)?.name : null)
    || (activity ? getActivityLocation(activity) : "Не указана");

  return {
    id: event.id,
    eventId: event.id,
    title: event.title || activity?.name || "Событие",
    date: dateStr,
    time: timeStr,
    location: locationName,
    activityId: event.activityId || null,
    activityName: activity?.name,
    trainerName: eventWithExtras.trainerInfo?.name || undefined,
    status,
    isToday: isEventToday && !isEventPast,
    startTime: eventDate, // Сохраняем дату для сортировки
  };
}

export default function Events() {
  const [createEventDialogOpen, setCreateEventDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortByName, setSortByName] = useState<"asc" | "desc" | null>(null);
  const [sortByDate, setSortByDate] = useState<"asc" | "desc" | null>(null);
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const canCreate = useCan("schedule.create");
  const canEdit = useCan("schedule.edit");
  const canDelete = useCan("schedule.delete");
  const role = useRole();

  // Определяем диапазон дат в зависимости от роли
  const dateRange = useMemo(() => {
    const today = new Date();
    const startDate = new Date(today);
    const endDate = new Date(today);
    
    if (role === "trainer") {
      // Для тренера: последние 4 недели и следующие 4 недели
      startDate.setDate(startDate.getDate() - 28);
      endDate.setDate(endDate.getDate() + 28);
    } else {
      // Для Owner/Admin: последние 7 дней и следующие 60 дней
      startDate.setDate(startDate.getDate() - 7);
      endDate.setDate(endDate.getDate() + 60);
    }
    
    return {
      start: startDate.toISOString(),
      end: endDate.toISOString(),
    };
  }, [role]);

  const { data: events = [], isLoading: eventsLoading } = useEventsQuery(dateRange);
  const { data: activities = [] } = useActivitiesQuery();
  
  // Загружаем локации для получения названий
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });

  // Преобразуем события в карточки
  const eventCards = useMemo(() => {
    return events.map((event) => transformEventToCard(event, activities, locations));
  }, [events, activities, locations]);

  // Фильтруем по поисковому запросу
  const filteredCards = useMemo(() => {
    let filtered = eventCards;
    
    // Применяем поиск
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (card) =>
          card.title.toLowerCase().includes(query) ||
          card.location.toLowerCase().includes(query) ||
          card.date.toLowerCase().includes(query) ||
          (card.trainerName?.toLowerCase().includes(query) || false) ||
          (card.activityName?.toLowerCase().includes(query) || false)
      );
    }
    
    // Применяем сортировку
    if (sortByName) {
      filtered = [...filtered].sort((a, b) => {
        const comparison = a.title.localeCompare(b.title, "ru", { sensitivity: "base" });
        return sortByName === "asc" ? comparison : -comparison;
      });
    } else if (sortByDate) {
      filtered = [...filtered].sort((a, b) => {
        const comparison = a.startTime.getTime() - b.startTime.getTime();
        return sortByDate === "asc" ? comparison : -comparison;
      });
    }
    
    return filtered;
  }, [eventCards, searchQuery, sortByName, sortByDate]);

  // Разделяем на категории в зависимости от роли
  const todayCards = useMemo(
    () => filteredCards.filter((card) => card.isToday),
    [filteredCards]
  );

  const upcomingCards = useMemo(() => {
    if (role === "trainer") {
      // Для тренера: предстоящие (не сегодня и не завершённые)
      return filteredCards.filter((card) => !card.isToday && card.status === "scheduled");
    } else {
      // Для Owner/Admin: предстоящие и текущие
      return filteredCards.filter((card) => card.status === "scheduled" || card.status === "ongoing");
    }
  }, [filteredCards, role]);

  const completedCards = useMemo(
    () => filteredCards.filter((card) => card.status === "completed"),
    [filteredCards]
  );

  const handleCreateClass = () => {
    setSelectedDate(new Date());
    setCreateEventDialogOpen(true);
  };

  const handleEventClick = (eventId: string) => {
    navigate(`/events/${eventId}`);
  };

  const handleMarkAttendance = (eventId: string) => {
    navigate(`/events/${eventId}/attendance`);
  };

  const handleSortByName = () => {
    if (sortByName === null) {
      setSortByName("asc");
      setSortByDate(null);
    } else if (sortByName === "asc") {
      setSortByName("desc");
    } else {
      setSortByName(null);
    }
  };

  const handleSortByDate = () => {
    if (sortByDate === null) {
      setSortByDate("asc");
      setSortByName(null);
    } else if (sortByDate === "asc") {
      setSortByDate("desc");
    } else {
      setSortByDate(null);
    }
  };

  // Определяем заголовок страницы в зависимости от роли
  const pageTitle = role === "trainer" ? "Мои события" : "Управление событиями";
  const pageDescription = role === "trainer" 
    ? "Управление расписанием и посещаемостью" 
    : "Создание, редактирование и планирование событий";

  // Определяем, использовать ли карточки или таблицу
  const useCardView = role !== "trainer";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{pageTitle}</h1>
          <p className="text-muted-foreground">{pageDescription}</p>
        </div>
        <PermissionGate permission="schedule.create">
          <Button 
            data-testid="button-create-class" 
            onClick={handleCreateClass}
          >
            <Plus className="h-4 w-4" />
            Создать событие
          </Button>
        </PermissionGate>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Поиск событий..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-search-classes"
          />
        </div>
      </div>

      {eventsLoading ? (
        <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
      ) : filteredCards.length === 0 ? (
        <Card className="p-12 text-center">
          <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-semibold mb-2">Нет событий</h3>
          <p className="text-muted-foreground mb-4">
            {role === "trainer" 
              ? "У вас пока нет назначенных событий"
              : "Создайте первое событие, чтобы начать планирование"}
          </p>
          <PermissionGate permission="schedule.create">
            <Button onClick={handleCreateClass} data-testid="button-create-first-class">
              <Plus className="h-4 w-4" />
              Создать событие
            </Button>
          </PermissionGate>
        </Card>
      ) : (
        <>
          {role === "trainer" ? (
            // Для тренера: вкладки с таблицей
            <Tabs defaultValue="today">
              <div className="flex items-center justify-between gap-4">
                <TabsList>
                  <TabsTrigger value="today" data-testid="tab-today">
                    Сегодня ({todayCards.length})
                  </TabsTrigger>
                  <TabsTrigger value="upcoming" data-testid="tab-upcoming">
                    Предстоящие ({upcomingCards.length})
                  </TabsTrigger>
                  <TabsTrigger value="completed" data-testid="tab-completed">
                    Завершённые ({completedCards.length})
                  </TabsTrigger>
                </TabsList>
                <div className="flex items-center gap-2">
                  <Button
                    variant={sortByName ? "default" : "outline"}
                    size="sm"
                    onClick={handleSortByName}
                    data-testid="button-sort-name"
                  >
                    {sortByName === "asc" ? (
                      <ArrowUp className="h-4 w-4 mr-2" />
                    ) : sortByName === "desc" ? (
                      <ArrowDown className="h-4 w-4 mr-2" />
                    ) : (
                      <ArrowUpDown className="h-4 w-4 mr-2" />
                    )}
                    Название
                  </Button>
                  <Button
                    variant={sortByDate ? "default" : "outline"}
                    size="sm"
                    onClick={handleSortByDate}
                    data-testid="button-sort-date"
                  >
                    {sortByDate === "asc" ? (
                      <ArrowUp className="h-4 w-4 mr-2" />
                    ) : sortByDate === "desc" ? (
                      <ArrowDown className="h-4 w-4 mr-2" />
                    ) : (
                      <ArrowUpDown className="h-4 w-4 mr-2" />
                    )}
                    Дата
                  </Button>
                </div>
              </div>

              <TabsContent value="today" className="mt-6">
                {todayCards.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">Нет событий на сегодня</div>
                ) : (
                  <div className="border rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Название</TableHead>
                          <TableHead>Время</TableHead>
                          <TableHead>Локация</TableHead>
                          <TableHead>Тренер</TableHead>
                          <TableHead>Статус</TableHead>
                          <TableHead className="text-right">Действия</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {todayCards.map((card) => (
                          <TableRow
                            key={card.id}
                            className="hover-elevate cursor-pointer"
                            onClick={() => handleEventClick(card.eventId)}
                            data-testid={`row-class-${card.id}`}
                          >
                            <TableCell className="font-medium">{card.title}</TableCell>
                            <TableCell>{card.time}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <MapPin className="h-4 w-4 text-muted-foreground" />
                                {card.location}
                              </div>
                            </TableCell>
                            <TableCell>{card.trainerName || "Не назначен"}</TableCell>
                            <TableCell>
                              <Badge variant="default">Сегодня</Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMarkAttendance(card.eventId);
                                }}
                                data-testid={`button-attendance-${card.id}`}
                              >
                                Отметить посещаемость
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="upcoming" className="mt-6">
                {upcomingCards.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">Нет предстоящих событий</div>
                ) : (
                  <div className="border rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Название</TableHead>
                          <TableHead>Дата</TableHead>
                          <TableHead>Время</TableHead>
                          <TableHead>Локация</TableHead>
                          <TableHead>Тренер</TableHead>
                          <TableHead>Статус</TableHead>
                          <TableHead className="text-right">Действия</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {upcomingCards.map((card) => (
                          <TableRow
                            key={card.id}
                            className="hover-elevate cursor-pointer"
                            onClick={() => handleEventClick(card.eventId)}
                            data-testid={`row-class-${card.id}`}
                          >
                            <TableCell className="font-medium">{card.title}</TableCell>
                            <TableCell>{card.date}</TableCell>
                            <TableCell>{card.time}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <MapPin className="h-4 w-4 text-muted-foreground" />
                                {card.location}
                              </div>
                            </TableCell>
                            <TableCell>{card.trainerName || "Не назначен"}</TableCell>
                            <TableCell>
                              <Badge variant="default">Запланировано</Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMarkAttendance(card.eventId);
                                }}
                                data-testid={`button-attendance-${card.id}`}
                              >
                                Подробнее
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="completed" className="mt-6">
                {completedCards.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">Нет завершённых событий</div>
                ) : (
                  <div className="border rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Название</TableHead>
                          <TableHead>Дата</TableHead>
                          <TableHead>Время</TableHead>
                          <TableHead>Локация</TableHead>
                          <TableHead>Тренер</TableHead>
                          <TableHead>Статус</TableHead>
                          <TableHead className="text-right">Действия</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {completedCards.map((card) => (
                          <TableRow
                            key={card.id}
                            className="hover-elevate cursor-pointer"
                            onClick={() => handleEventClick(card.eventId)}
                            data-testid={`row-class-${card.id}`}
                          >
                            <TableCell className="font-medium">{card.title}</TableCell>
                            <TableCell>{card.date}</TableCell>
                            <TableCell>{card.time}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <MapPin className="h-4 w-4 text-muted-foreground" />
                                {card.location}
                              </div>
                            </TableCell>
                            <TableCell>{card.trainerName || "Не назначен"}</TableCell>
                            <TableCell>
                              <Badge variant="secondary">Завершено</Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMarkAttendance(card.eventId);
                                }}
                                data-testid={`button-attendance-${card.id}`}
                              >
                                Посещаемость
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          ) : (
            // Для Owner/Admin: вкладки с карточками
            <Tabs defaultValue="upcoming">
              <div className="flex items-center justify-between gap-4">
                <TabsList>
                  <TabsTrigger value="upcoming" data-testid="tab-upcoming">
                    Предстоящие ({upcomingCards.length})
                  </TabsTrigger>
                  <TabsTrigger value="completed" data-testid="tab-completed">
                    Завершённые ({completedCards.length})
                  </TabsTrigger>
                </TabsList>
                <div className="flex items-center gap-2">
                  <Button
                    variant={sortByName ? "default" : "outline"}
                    size="sm"
                    onClick={handleSortByName}
                    data-testid="button-sort-name"
                  >
                    {sortByName === "asc" ? (
                      <ArrowUp className="h-4 w-4 mr-2" />
                    ) : sortByName === "desc" ? (
                      <ArrowDown className="h-4 w-4 mr-2" />
                    ) : (
                      <ArrowUpDown className="h-4 w-4 mr-2" />
                    )}
                   Название
                  </Button>
                  <Button
                    variant={sortByDate ? "default" : "outline"}
                    size="sm"
                    onClick={handleSortByDate}
                    data-testid="button-sort-date"
                  >
                    {sortByDate === "asc" ? (
                      <ArrowUp className="h-4 w-4 mr-2" />
                    ) : sortByDate === "desc" ? (
                      <ArrowDown className="h-4 w-4 mr-2" />
                    ) : (
                      <ArrowUpDown className="h-4 w-4 mr-2" />
                    )}
                    Дата
                  </Button>
                </div>
              </div>

              <TabsContent value="upcoming" className="mt-6">
                {upcomingCards.length === 0 ? (
                  <Card className="p-12 text-center">
                    <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">Нет предстоящих событий</h3>
                    <p className="text-muted-foreground mb-4">
                      Создайте первое событие, чтобы начать планирование
                    </p>
                    <PermissionGate permission="schedule.create">
                      <Button onClick={handleCreateClass} data-testid="button-create-first-class">
                        <Plus className="h-4 w-4" />
                        Создать событие
                      </Button>
                    </PermissionGate>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {upcomingCards.map((card) => (
                      <Card 
                        key={card.id} 
                        className="cursor-pointer hover-elevate" 
                        onClick={() => handleEventClick(card.eventId)}
                        data-testid={`card-class-${card.id}`}
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <CardTitle className="text-lg">{card.title}</CardTitle>
                          </div>
                          {card.activityName && (
                            <p className="text-sm text-muted-foreground">Из тренировки: {card.activityName}</p>
                          )}
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="flex items-center gap-2 text-sm">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            <span>{card.date}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <Clock className="h-4 w-4 text-muted-foreground" />
                            <span>{card.time}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <MapPin className="h-4 w-4 text-muted-foreground" />
                            <span>{card.location}</span>
                          </div>
                          {card.trainerName && (
                            <div className="flex items-center gap-2 text-sm">
                              <Users className="h-4 w-4 text-muted-foreground" />
                              <span>Тренер: {card.trainerName}</span>
                            </div>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full mt-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkAttendance(card.eventId);
                            }}
                            data-testid={`button-attendance-${card.id}`}
                          >
                            Отметить посещаемость
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="completed" className="mt-6">
                {completedCards.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">Нет завершённых событий</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {completedCards.map((card) => (
                      <Card 
                        key={card.id} 
                        className="cursor-pointer hover-elevate" 
                        onClick={() => handleEventClick(card.eventId)}
                        data-testid={`card-class-${card.id}`}
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <CardTitle className="text-lg">{card.title}</CardTitle>
                          </div>
                          {card.activityName && (
                            <p className="text-sm text-muted-foreground">Из тренировки: {card.activityName}</p>
                          )}
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="flex items-center gap-2 text-sm">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            <span>{card.date}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <Clock className="h-4 w-4 text-muted-foreground" />
                            <span>{card.time}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <MapPin className="h-4 w-4 text-muted-foreground" />
                            <span>{card.location}</span>
                          </div>
                          {card.trainerName && (
                            <div className="flex items-center gap-2 text-sm">
                              <Users className="h-4 w-4 text-muted-foreground" />
                              <span>Тренер: {card.trainerName}</span>
                            </div>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full mt-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkAttendance(card.eventId);
                            }}
                            data-testid={`button-attendance-${card.id}`}
                          >
                            Посещаемость
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </>
      )}

      <CreateEventDialog
        open={createEventDialogOpen}
        onOpenChange={setCreateEventDialogOpen}
        selectedDate={selectedDate}
        selectedHour={selectedHour}
      />
    </div>
  );
}
