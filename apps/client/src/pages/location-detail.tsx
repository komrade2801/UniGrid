import { useParams, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { Location, Activity, Event } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useCan } from "@/hooks/use-permissions";
import { PermissionGate } from "@/components/permission-gate";
import { getActivityTitle, getActivityDescription, getActivitySchedule, getActivityColor } from "@/lib/activity-helpers";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft, MapPin, Users, Maximize, Edit, Calendar, Trash2, X, Plus, Check, ChevronsUpDown, Clock } from "lucide-react";
import { useEventsQuery } from "@/hooks/use-events";
import { format, parseISO, isToday, isPast } from "date-fns";
import { ru } from "date-fns/locale";
import { useNavigateBack } from "@/hooks/use-navigate-back";
import { useState, useMemo, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

// Схема валидации для формы редактирования локации
const locationEditFormSchema = z.object({
  name: z.string().min(1, "Название локации обязательно"),
  address: z.string().optional(),
  description: z.string().optional(),
  capacity: z.number().min(0, "Вместимость не может быть отрицательной").optional(),
  area: z.number().min(0, "Площадь не может быть отрицательной").optional(),
  floor: z.string().optional(),
  equipment: z.array(z.string()).optional(),
  amenities: z.array(z.string()).optional(),
});

type LocationEditFormData = z.infer<typeof locationEditFormSchema>;

import { COMMON_EQUIPMENT, COMMON_AMENITIES } from "@/lib/location-constants";

export default function LocationDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const { toast } = useToast();
  const canDelete = useCan("locations.delete");
  const goBack = useNavigateBack("/locations");

  // Состояние для управления оборудованием и удобствами
  const [equipmentItems, setEquipmentItems] = useState<string[]>([]);
  const [amenitiesItems, setAmenitiesItems] = useState<string[]>([]);
  const [equipmentInputValue, setEquipmentInputValue] = useState("");
  const [amenitiesInputValue, setAmenitiesInputValue] = useState("");
  const [equipmentSearchOpen, setEquipmentSearchOpen] = useState(false);
  const [amenitiesSearchOpen, setAmenitiesSearchOpen] = useState(false);

  // Все хуки должны быть вызваны до условных возвратов
  const deleteLocationMutation = useMutation({
    mutationFn: async (locationId: string) => {
      return await apiRequest("DELETE", `/api/locations/${locationId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === "/api/locations" });
      toast({ title: "Локация удалена успешно" });
      navigate("/locations");
    },
    onError: (error: any) => {
      // Обработка ошибки конфликта (409)
      if (error?.status === 409 || error?.response?.status === 409) {
        const errorData = error?.response?.data || error?.data;
        const message = errorData?.message || "Локация используется в группах или событиях. Сначала удалите или измените связанные записи.";
        toast({ 
          title: "Невозможно удалить локацию", 
          description: message,
          variant: "destructive",
          duration: 5000
        });
      } else {
        toast({ 
          title: "Ошибка удаления локации", 
          description: error?.message || "Не удалось удалить локацию",
          variant: "destructive" 
        });
      }
    },
  });

  // Фильтруем варианты для поиска оборудования
  const filteredEquipment = useMemo(() => {
    if (!equipmentInputValue) return COMMON_EQUIPMENT.filter(item => !equipmentItems.includes(item));
    const query = equipmentInputValue.toLowerCase();
    return COMMON_EQUIPMENT.filter(item => 
      item.toLowerCase().includes(query) && !equipmentItems.includes(item)
    );
  }, [equipmentInputValue, equipmentItems]);

  // Фильтруем варианты для поиска удобств
  const filteredAmenities = useMemo(() => {
    if (!amenitiesInputValue) return COMMON_AMENITIES.filter(item => !amenitiesItems.includes(item));
    const query = amenitiesInputValue.toLowerCase();
    return COMMON_AMENITIES.filter(item => 
      item.toLowerCase().includes(query) && !amenitiesItems.includes(item)
    );
  }, [amenitiesInputValue, amenitiesItems]);

  // Обработчики для оборудования
  const handleAddEquipment = (item: string) => {
    const trimmedItem = item.trim();
    if (trimmedItem && !equipmentItems.includes(trimmedItem)) {
      setEquipmentItems([...equipmentItems, trimmedItem]);
      setEquipmentInputValue("");
      setEquipmentSearchOpen(false);
    }
  };

  const handleRemoveEquipment = (item: string) => {
    setEquipmentItems(equipmentItems.filter(i => i !== item));
  };

  const handleAddEquipmentFromInput = () => {
    if (equipmentInputValue.trim()) {
      handleAddEquipment(equipmentInputValue);
    }
  };

  // Обработчики для удобств
  const handleAddAmenity = (item: string) => {
    const trimmedItem = item.trim();
    if (trimmedItem && !amenitiesItems.includes(trimmedItem)) {
      setAmenitiesItems([...amenitiesItems, trimmedItem]);
      setAmenitiesInputValue("");
      setAmenitiesSearchOpen(false);
    }
  };

  const handleRemoveAmenity = (item: string) => {
    setAmenitiesItems(amenitiesItems.filter(i => i !== item));
  };

  const handleAddAmenityFromInput = () => {
    if (amenitiesInputValue.trim()) {
      handleAddAmenity(amenitiesInputValue);
    }
  };

  const updateLocationMutation = useMutation({
    mutationFn: async (data: LocationEditFormData) => {
      if (!id) throw new Error("ID локации не найден");
      return await apiRequest("PUT", `/api/locations/${id}`, {
        name: data.name,
        metadata: {
          address: data.address,
          capacity: data.capacity,
          area: data.area,
          floor: data.floor,
          notes: data.description,
          equipment: equipmentItems.length > 0 ? equipmentItems : undefined,
          amenities: amenitiesItems.length > 0 ? amenitiesItems : undefined,
        },
      });
    },
    onSuccess: () => {
      // Инвалидируем и общий список, и конкретную локацию
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === "/api/locations" });
      if (id) {
        queryClient.invalidateQueries({ queryKey: [`/api/locations/${id}`] });
      }
      toast({ title: "Локация обновлена успешно" });
      setIsEditDialogOpen(false);
      form.reset();
    },
    onError: (error: any) => {
      toast({ 
        title: "Ошибка обновления локации", 
        description: error?.message || "Не удалось обновить локацию",
        variant: "destructive" 
      });
    },
  });

  const form = useForm<LocationEditFormData>({
    resolver: zodResolver(locationEditFormSchema),
    defaultValues: {
      name: "",
      address: "",
      description: "",
      capacity: undefined,
      area: undefined,
      floor: "",
      equipment: [],
      amenities: [],
    },
  });

  const { data: location, isLoading: isLoadingLocation } = useQuery<Location>({
    queryKey: [`/api/locations/${id}`],
  });

  const { data: activities = [] } = useQuery<Activity[]>({
    queryKey: ["/api/activities"],
  });

  // Загружаем события для этой локации
  const now = new Date();
  const startDate = format(now, "yyyy-MM-dd");
  const endDate = format(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000), "yyyy-MM-dd"); // +30 дней
  
  const { data: events = [], isLoading: isLoadingEvents } = useEventsQuery({
    start: startDate,
    end: endDate,
  });

  // Фильтруем события по локации
  const eventsAtLocation = useMemo(() => {
    if (!location || !events) return [];
    return events.filter((event: Event) => event.locationId === location.id);
  }, [events, location]);

  // Фильтруем тренировки (Activities), привязанные к локации
  const activitiesAtLocation = useMemo(() => {
    if (!location) return [];
    return activities.filter((activity: Activity) => activity.defaultLocationId === location.id);
  }, [activities, location]);


  const handleDelete = () => {
    if (id) {
      deleteLocationMutation.mutate(id);
      setDeleteDialogOpen(false);
    }
  };

  // Обновляем форму при изменении location или открытии диалога
  useEffect(() => {
    if (location && isEditDialogOpen) {
      const equipmentArray = location.metadata?.equipment || [];
      const amenitiesArray = location.metadata?.amenities || [];
      
      setEquipmentItems(equipmentArray);
      setAmenitiesItems(amenitiesArray);
      
      form.reset({
        name: location.name,
        address: (location.metadata?.address as string) || "",
        description: (location.metadata?.notes as string) || "",
        capacity: location.metadata?.capacity,
        area: location.metadata?.area,
        floor: (location.metadata?.floor as string) || "",
        equipment: equipmentArray,
        amenities: amenitiesArray,
      });
    } else {
      // Сбрасываем при закрытии диалога
      setEquipmentItems([]);
      setAmenitiesItems([]);
      setEquipmentInputValue("");
      setAmenitiesInputValue("");
    }
  }, [location, isEditDialogOpen, form]);

  // Обновляем форму при открытии диалога редактирования
  const handleEditDialogOpenChange = (open: boolean) => {
    setIsEditDialogOpen(open);
  };

  const handleSubmit = (data: LocationEditFormData) => {
    // Синхронизируем состояние с данными формы
    const submitData = {
      ...data,
      equipment: equipmentItems,
      amenities: amenitiesItems,
    };
    updateLocationMutation.mutate(submitData);
  };

  if (isLoadingLocation) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-muted-foreground">Загрузка...</div>
      </div>
    );
  }

  if (!location) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
        <div className="text-muted-foreground">Локация не найдена</div>
        <Button variant="outline" onClick={() => navigate("/locations")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Вернуться к списку
        </Button>
      </div>
    );
  }

  const dayNames = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={goBack}
            data-testid="button-back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-3xl font-bold">{location.name}</h1>
            <p className="text-muted-foreground">{location.metadata?.address || "—"}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setIsEditDialogOpen(true)} data-testid="button-edit-location">
            <Edit className="h-4 w-4 mr-2" />
            Редактировать
          </Button>
          <PermissionGate permission="locations.delete">
            <Button
              variant="destructive"
              onClick={() => setDeleteDialogOpen(true)}
              data-testid="button-delete-location"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Удалить
            </Button>
          </PermissionGate>
        </div>
      </div>

      {/* Временно скрыто: Вместимость, Площадь */}
      
      <Card>
        <CardHeader>
          <CardTitle>Информация</CardTitle>
          <CardDescription>Основные данные о локации</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="text-sm font-medium text-muted-foreground mb-1">Адрес</div>
            <div className="text-sm flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              {location.metadata?.address || "—"}
            </div>
          </div>
          
          <Separator />

          <div>
            <div className="text-sm font-medium text-muted-foreground mb-1">Описание</div>
            <div className="text-sm">{(location.metadata?.notes as string) || "Нет описания"}</div>
          </div>
        </CardContent>
      </Card>
      
      {/* Временно скрыто: Оборудование и удобства */}

      {/* Карточка "Тренировки" */}
      <Card>
        <CardHeader>
          <CardTitle>Тренировки в этой локации</CardTitle>
          <CardDescription>
            {activitiesAtLocation.length > 0 
              ? `Всего тренировок: ${activitiesAtLocation.length}` 
              : "Нет тренировок, привязанных к этой локации"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {activitiesAtLocation.length > 0 ? (
            <div className="max-h-[500px] overflow-y-auto space-y-4 pr-2">
              {activitiesAtLocation.map((activity) => {
                const schedule = getActivitySchedule(activity);
                const dayNames = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];
                return (
                  <div
                    key={activity.id}
                    className="flex items-center justify-between p-4 border rounded-lg hover-elevate active-elevate-2 cursor-pointer"
                    onClick={() => navigate(`/activities/${activity.id}`)}
                    data-testid={`activity-card-${activity.id}`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className="h-12 w-1 rounded-full"
                        style={{ backgroundColor: getActivityColor(activity) }}
                      />
                      <div>
                        <div className="font-medium">{getActivityTitle(activity)}</div>
                        {schedule && (
                          <div className="text-sm text-muted-foreground">
                            {dayNames[(schedule.dayOfWeek + 6) % 7]} • {schedule.startTime} - {schedule.endTime}
                          </div>
                        )}
                        {!schedule && (
                          <div className="text-sm text-muted-foreground">
                            Расписание не настроено
                          </div>
                        )}
                      </div>
                    </div>
                    <Badge variant="secondary">
                      Тренировка
                    </Badge>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              В этой локации пока нет тренировок
            </div>
          )}
        </CardContent>
      </Card>

      {/* Карточка "События" */}
      <Card>
        <CardHeader>
          <CardTitle>События в этой локации</CardTitle>
          <CardDescription>
            {isLoadingEvents 
              ? "Загрузка событий..." 
              : eventsAtLocation.length > 0 
                ? `Всего событий: ${eventsAtLocation.length}` 
                : "Нет событий в этой локации"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingEvents ? (
            <div className="text-center py-8 text-muted-foreground">
              Загрузка событий...
            </div>
          ) : eventsAtLocation.length > 0 ? (
            <div className="max-h-[600px] overflow-y-auto space-y-4 pr-2">
              {eventsAtLocation.map((event: Event & { trainerInfo?: { name?: string; role?: string } }) => {
                const startTimeStr = typeof event.startTime === 'string' ? event.startTime : event.startTime.toISOString();
                const endTimeStr = event.endTime ? (typeof event.endTime === 'string' ? event.endTime : event.endTime.toISOString()) : null;
                
                const eventDate = parseISO(startTimeStr);
                const endDate = endTimeStr ? parseISO(endTimeStr) : null;
                
                const dateStr = format(eventDate, "d MMMM yyyy", { locale: ru });
                const timeStr = endDate 
                  ? `${format(eventDate, "HH:mm")} - ${format(endDate, "HH:mm")}`
                  : format(eventDate, "HH:mm");
                
                const isEventPast = endDate ? isPast(endDate) : isPast(eventDate);
                const isEventToday = isToday(eventDate);
                
                // Получаем цвет события
                const eventColor = (event.materials as any)?.color || 
                  (event.activityId ? activities.find(a => a.id === event.activityId) ? getActivityColor(activities.find(a => a.id === event.activityId)!) : undefined : undefined) ||
                  "#6366f1";
                
                // Получаем название активности
                const activity = event.activityId ? activities.find(a => a.id === event.activityId) : null;
                
                return (
                  <div
                    key={event.id}
                    className="flex items-center justify-between p-4 border rounded-lg hover-elevate active-elevate-2 cursor-pointer"
                    onClick={() => navigate(`/events/${event.id}`)}
                    data-testid={`event-card-${event.id}`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className="h-12 w-1 rounded-full"
                        style={{ backgroundColor: eventColor }}
                      />
                      <div>
                        <div className="font-medium">{event.title || activity?.name || "Событие"}</div>
                        <div className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                          <Calendar className="h-3 w-3" />
                          <span>{dateStr}</span>
                          <Clock className="h-3 w-3 ml-2" />
                          <span>{timeStr}</span>
                        </div>
                        {activity && (
                          <div className="text-xs text-muted-foreground mt-1">
                            Из тренировки: {activity.name}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <Badge variant={isEventPast ? "secondary" : isEventToday ? "default" : "outline"}>
                        {isEventPast ? "Завершено" : isEventToday ? "Сегодня" : "Запланировано"}
                      </Badge>
                      {event.trainerInfo?.name && (
                        <Badge variant="secondary">
                          {event.trainerInfo.name}
                        </Badge>
                      )}
                      {!event.trainerInfo?.name && (
                        <Badge variant="secondary">
                          Без тренера
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              В этой локации пока нет событий
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isEditDialogOpen} onOpenChange={handleEditDialogOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Редактировать локацию</DialogTitle>
            <DialogDescription>
              Измените информацию о локации
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 px-1">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Название <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-edit-name" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Адрес</FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-edit-address" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Описание</FormLabel>
                    <FormControl>
                      <Textarea 
                        {...field} 
                        rows={3}
                        data-testid="textarea-edit-description"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {/* Временно скрыто: Вместимость, Площадь, Этаж, Оборудование, Удобства */}
              <DialogFooter>
                <Button 
                  type="button"
                  variant="outline" 
                  onClick={() => setIsEditDialogOpen(false)}
                >
                  Отмена
                </Button>
                <Button 
                  type="submit"
                  disabled={updateLocationMutation.isPending}
                  data-testid="button-submit-edit"
                >
                  {updateLocationMutation.isPending ? "Сохранение..." : "Сохранить"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Диалог подтверждения удаления */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить локацию?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить локацию{" "}
              <span className="font-semibold text-foreground">
                {location?.name || ""}
              </span>
              ? Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteLocationMutation.isPending}
            >
              {deleteLocationMutation.isPending ? "Удаление..." : "Удалить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
