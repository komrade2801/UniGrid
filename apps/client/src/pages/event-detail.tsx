import { useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { 
  Calendar, 
  Clock, 
  Users, 
  MapPin,
  ArrowLeft,
  Edit,
  Trash2,
  ClipboardCheck,
  Menu,
  AlertTriangle
} from "lucide-react";
import { useLocation } from "wouter";
import { format, parseISO } from "date-fns";
import { ru } from "date-fns/locale";
import { useEventQuery } from "@/hooks/use-events";
import { useActivityQuery } from "@/hooks/use-activities";
import { useAssignmentsQuery } from "@/hooks/use-assignments";
import { PermissionGate } from "@/components/permission-gate";
import type { Event, Activity, Location } from "@shared/schema";
import { client } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CreateEventDialog } from "@/components/create-event-dialog";
import { EventParticipantsList } from "@/components/event-participants-list";
import { useDeleteEventMutation } from "@/hooks/use-events";
import { useState, useMemo } from "react";
import { useNavigateBack } from "@/hooks/use-navigate-back";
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

const EVENT_STATUS_LABELS = {
  scheduled: "Запланировано",
  completed: "Завершено",
  canceled: "Отменено",
};

const EVENT_STATUS_VARIANTS = {
  scheduled: "default" as const,
  completed: "secondary" as const,
  canceled: "destructive" as const,
};

export default function EventDetail() {
  const [, params] = useRoute("/events/:id");
  const [, setLocation] = useLocation();
  const eventId = params?.id;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const goBack = useNavigateBack("/events");

  const { data: eventData, isLoading } = useEventQuery(eventId || "");
  
  // ВАЖНО: Все хуки должны вызываться до любых условных возвратов
  // Стабилизируем activityId, чтобы избежать изменения queryKey между рендерами
  const activityId = useMemo(() => eventData?.activityId || "", [eventData?.activityId]);
  
  // Загружаем активность, если событие связано с активностью
  const { data: activityData } = useActivityQuery(activityId);

  // Загружаем назначения активности для получения информации о сотрудниках и учениках
  const { data: assignments = [] } = useAssignmentsQuery({
    activityId: activityId || undefined,
  });

  // Загружаем локации для получения названий
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });

  // Получаем всех участников организации для определения ролей
  // ВАЖНО: хук должен вызываться всегда, без условий, чтобы не нарушать правила хуков
  type Participant = { id: string; role?: string; name?: string; [key: string]: any };
  const { data: allParticipants = [] } = useQuery<Participant[]>({
    queryKey: ["/api/participants"],
  });

  // ВАЖНО: Все useMemo должны быть до условных возвратов
  // Получаем информацию о тренерах (используем безопасный доступ)
  const trainerInfo = eventData ? (eventData as any).trainerInfo : null;

  // Вспомогательные функции для работы с сотрудниками (объявляем до useMemo)
  const getInitials = (name: string): string => {
    return name
      .split(" ")
      .map(n => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const formatRole = (role: string): string => {
    const roleMap: Record<string, string> = {
      head_coach: "Главный тренер",
      assistant: "Помощник тренера",
      coach: "Тренер",
    };
    return roleMap[role] || role;
  };

  // Подсчитываем количество учеников из назначений
  const studentsCount: number = useMemo(() => {
    if (!activityData) return 0;
    
    // Считаем группы, привязанные к активности
    const cohortAssignments = assignments.filter((a: any) => a.participantGroupId);
    // Для упрощения показываем количество групп
    // В будущем можно добавить точный подсчет через API
    return cohortAssignments.length > 0 ? -2 : 0; // -2 означает "есть группы, точное количество неизвестно"
  }, [assignments, activityData]);

  // Получаем список сотрудников с разделением по ролям
  const getStaffByRole = useMemo(() => {
    if (!trainerInfo) {
      return { trainers: [], admins: [], owners: [], all: [] };
    }
    const staffList: Array<{name: string; role?: string; customRate?: number; memberId?: string}> = [];
    
    // Собираем сотрудников из trainerInfo
    if (trainerInfo?.eventStaff) {
      trainerInfo.eventStaff.forEach((staff: any) => {
        staffList.push({
          name: staff.name,
          role: staff.role,
          customRate: staff.customRate,
          memberId: staff.memberId,
        });
      });
    } else if (trainerInfo?.fromActivity) {
      trainerInfo.fromActivity.forEach((staff: any) => {
        staffList.push({
          name: staff.name,
          memberId: staff.memberId,
        });
      });
    }

    // Определяем роли сотрудников из allParticipants
    const staffWithRoles = staffList.map((staff) => {
      if (staff.memberId && Array.isArray(allParticipants) && allParticipants.length > 0) {
        const participant = allParticipants.find((p: Participant) => p.id === staff.memberId);
        if (participant) {
          return {
            ...staff,
            organizationRole: participant.role, // Роль в организации (Trainer, Admin, Owner)
          };
        }
      }
      return staff;
    });

    // Разделяем по ролям
    // Сначала определяем владельцев и администраторов (приоритет)
    const owners = staffWithRoles.filter((s: any) => s.organizationRole === "Owner");
    const admins = staffWithRoles.filter((s: any) => s.organizationRole === "Admin");
    
    // Получаем ID владельцев и администраторов, чтобы исключить их из тренеров
    const excludedIds = new Set([
      ...owners.map((o: any) => o.memberId),
      ...admins.map((a: any) => a.memberId),
    ].filter(Boolean));
    
    // Тренеры - только те, у кого роль Trainer или нет роли в организации, но НЕ Admin/Owner
    const trainers = staffWithRoles.filter((s: any) => {
      // Исключаем тех, кто уже в админах или владельцах
      if (s.memberId && excludedIds.has(s.memberId)) {
        return false;
      }
      
      // Если есть роль в организации, проверяем что это Trainer
      if (s.organizationRole) {
        return s.organizationRole === "Trainer";
      }
      
      // Если нет роли в организации, но есть role (head_coach, assistant и т.д.), считаем тренером
      return !!s.role;
    });

    return { trainers, admins, owners, all: staffWithRoles };
  }, [trainerInfo, allParticipants]);

  // Мутация для удаления события
  const deleteEventMutation = useDeleteEventMutation();
  
  const handleDeleteEvent = async () => {
    if (!eventId) return;
    
    try {
      await deleteEventMutation.mutateAsync(eventId);
      toast({
        title: "Событие удалено",
        description: "Событие и все записи посещаемости успешно удалены",
      });
      goBack();
    } catch (error) {
      toast({
        title: "Ошибка",
        description: error instanceof Error ? error.message : "Не удалось удалить событие",
        variant: "destructive",
      });
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-muted animate-pulse rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader className="h-32 animate-pulse bg-muted" />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  if (!eventData) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <h2 className="text-2xl font-bold mb-2">Событие не найдено</h2>
        <p className="text-muted-foreground mb-4">Запрошенное событие не существует</p>
        <Button onClick={goBack}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Вернуться к списку
        </Button>
      </div>
    );
  }

  // Обрабатываем даты
  const startTimeStr = typeof eventData.startTime === 'string' ? eventData.startTime : eventData.startTime.toISOString();
  const endTimeStr = eventData.endTime ? (typeof eventData.endTime === 'string' ? eventData.endTime : eventData.endTime.toISOString()) : null;
  
  const eventDate = parseISO(startTimeStr);
  const endDate = endTimeStr ? parseISO(endTimeStr) : null;
  
  const dateStr = format(eventDate, "d MMMM yyyy", { locale: ru });
  const timeStr = endDate 
    ? `${format(eventDate, "HH:mm")} - ${format(endDate, "HH:mm")}`
    : format(eventDate, "HH:mm");

  // Получаем название локации
  const locationName = (eventData as any).locationName 
    || (eventData.locationId ? locations.find(l => l.id === eventData.locationId)?.name : null)
    || "Не указана";

  const getTrainersList = (): Array<{name: string; role?: string; customRate?: number; organizationRole?: string}> => {
    return getStaffByRole.trainers;
  };

  const getAdminsList = (): Array<{name: string; role?: string; organizationRole?: string}> => {
    return getStaffByRole.admins;
  };

  const getOwnersList = (): Array<{name: string; role?: string; organizationRole?: string}> => {
    return getStaffByRole.owners;
  };

  const hasTrainers = (): boolean => {
    return getStaffByRole.trainers.length > 0;
  };

  const hasAdmins = (): boolean => {
    return getStaffByRole.admins.length > 0;
  };

  const hasOwners = (): boolean => {
    return getStaffByRole.owners.length > 0;
  };

  const hasAnyStaff = (): boolean => {
    return getTotalStaffCount() > 0;
  };

  const getTotalStaffCount = (): number => {
    return getStaffByRole.all.length;
  };

  const getStaffCountLabel = (): string => {
    const count = getTotalStaffCount();
    if (count === 0) return "не назначено";
    if (count === 1) return "сотрудник";
    if (count < 5) return "сотрудника";
    return "сотрудников";
  };

  const handleDelete = () => {
    setIsDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    setIsDeleteDialogOpen(false);
    await handleDeleteEvent();
  };

  const handleEdit = () => {
    setIsEditDialogOpen(true);
  };

  const handleMarkAttendance = () => {
    setLocation(`/events/${eventId}/attendance`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={goBack}
            data-testid="button-back"
            className="shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-bold truncate">{eventData.title || "Событие"}</h1>
              <Badge variant={EVENT_STATUS_VARIANTS[eventData.status]} className="shrink-0">
                {EVENT_STATUS_LABELS[eventData.status]}
              </Badge>
            </div>
            {activityData && (
              <p className="text-muted-foreground mt-1 truncate">
                Из тренировки: {activityData.name}
              </p>
            )}
            {!activityData && eventData.activityId === null && (
              <p className="text-muted-foreground mt-1">
                Разовое событие
              </p>
            )}
          </div>
        </div>
        {/* Кнопки действий - десктопная версия */}
        <div className="hidden lg:flex gap-2 shrink-0">
          <Button
            onClick={handleMarkAttendance}
            data-testid="button-attendance"
          >
            <ClipboardCheck className="h-4 w-4 mr-2" />
            Посещаемость
          </Button>
          <PermissionGate permission="schedule.edit">
            <Button
              variant="outline"
              onClick={handleEdit}
              data-testid="button-edit-event"
            >
              <Edit className="h-4 w-4 mr-2" />
              Редактировать
            </Button>
          </PermissionGate>
          <PermissionGate permission="schedule.delete">
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteEventMutation.isPending}
              data-testid="button-delete-event"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Удалить
            </Button>
          </PermissionGate>
        </div>
        {/* Выпадающее меню - мобильная версия и когда кнопки не влезают */}
        <div className="lg:hidden shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" data-testid="button-menu">
                <Menu className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleMarkAttendance} data-testid="menu-item-attendance">
                <ClipboardCheck className="h-4 w-4 mr-2" />
                Посещаемость
              </DropdownMenuItem>
               <PermissionGate permission="schedule.edit">
                 <DropdownMenuItem onClick={handleEdit} data-testid="menu-item-edit">
                   <Edit className="h-4 w-4 mr-2" />
                   Редактировать
                 </DropdownMenuItem>
               </PermissionGate>
               <PermissionGate permission="schedule.delete">
                 <DropdownMenuItem 
                   onClick={handleDelete} 
                   disabled={deleteEventMutation.isPending}
                   className="text-destructive focus:text-destructive"
                   data-testid="menu-item-delete"
                 >
                   <Trash2 className="h-4 w-4 mr-2" />
                   Удалить
                 </DropdownMenuItem>
               </PermissionGate>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Основная информация */}
        <div className="lg:col-span-2 space-y-6">
          {/* Дата и время */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Дата и время
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span className="text-lg">{dateStr}</span>
              </div>
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="text-lg">{timeStr}</span>
              </div>
            </CardContent>
          </Card>

          {/* Локация */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5" />
                Локация
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-lg">{locationName}</p>
            </CardContent>
          </Card>

          {/* Сотрудники - объединенная карточка */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Сотрудники
              </CardTitle>
              <CardDescription>
                {getTotalStaffCount()} {getStaffCountLabel()}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Владелец */}
              {hasOwners() && (
                <div>
                  <h4 className="text-sm font-semibold text-muted-foreground mb-2">
                    Владелец
                  </h4>
                  <div className="space-y-2">
                    {getOwnersList().map((owner, idx) => (
                      <div key={idx} className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-medium">
                          {getInitials(owner.name)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{owner.name}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Администраторы */}
              {hasAdmins() && (
                <>
                  {hasOwners() && <Separator />}
                  <div>
                    <h4 className="text-sm font-semibold text-muted-foreground mb-2">
                      Администраторы
                    </h4>
                    <div className="space-y-2">
                      {getAdminsList().map((admin, idx) => (
                        <div key={idx} className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-medium">
                            {getInitials(admin.name)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{admin.name}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Тренеры */}
              {hasTrainers() && (
                <>
                  {(hasOwners() || hasAdmins()) && <Separator />}
                  <div>
                    <h4 className="text-sm font-semibold text-muted-foreground mb-2">
                      Тренеры
                    </h4>
                    <div className="space-y-2">
                      {getTrainersList().map((trainer, idx) => (
                        <div key={idx} className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-medium">
                            {getInitials(trainer.name)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{trainer.name}</p>
                          </div>
                          {trainer.customRate && (
                            <Badge variant="outline" className="text-xs">
                              {trainer.customRate} ₽
                            </Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {!hasAnyStaff() && (
                <p className="text-muted-foreground text-sm">Сотрудники не назначены</p>
              )}
            </CardContent>
          </Card>

          {/* Участники события */}
          {eventId && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Участники
                </CardTitle>
                <CardDescription>
                  Список записанных на событие учеников
                </CardDescription>
              </CardHeader>
              <CardContent>
                <EventParticipantsList eventId={eventId} />
              </CardContent>
            </Card>
          )}

          {/* Заметки */}
          {eventData.notes && (
            <Card>
              <CardHeader>
                <CardTitle>Заметки</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap">{eventData.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Боковая панель */}
        <div className="space-y-6">
          {/* Статус */}
          <Card>
            <CardHeader>
              <CardTitle>Статус</CardTitle>
            </CardHeader>
            <CardContent>
              <Badge variant={EVENT_STATUS_VARIANTS[eventData.status]} className="text-lg">
                {EVENT_STATUS_LABELS[eventData.status]}
              </Badge>
            </CardContent>
          </Card>

          {/* Информация о событии */}
          <Card>
            <CardHeader>
              <CardTitle>Информация</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Тип события</span>
                <span className="font-semibold">
                  {eventData.activityId ? "Из тренировки" : "Разовое"}
                </span>
              </div>
              <Separator />
              {eventData.activityId && activityData && (
                <>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Тренировка</span>
                    <span className="font-semibold truncate ml-2">{activityData.name}</span>
                  </div>
                  <Separator />
                </>
              )}
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Локация</span>
                <span className="font-semibold truncate ml-2">{locationName}</span>
              </div>
              {/* Цвет события */}
              {((eventData.materials as any)?.color || (activityData?.materials as any)?.color) && (
                <>
                  <Separator />
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Цвет</span>
                    <div className="flex items-center gap-2">
                      <div 
                        className="w-5 h-5 rounded border border-border" 
                        style={{ 
                          backgroundColor: (eventData.materials as any)?.color || (activityData?.materials as any)?.color 
                        }}
                      />
                      <span className="font-mono text-xs text-muted-foreground">
                        {(eventData.materials as any)?.color || (activityData?.materials as any)?.color}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Связь с тренировкой */}
          {activityData && (
            <Card>
              <CardHeader>
                <CardTitle>Тренировка</CardTitle>
                <CardDescription>
                  Событие из серии тренировок
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <p className="font-medium">{activityData.name}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => setLocation(`/activities/${activityData.id}`)}
                  >
                    Перейти к тренировке
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

        </div>
      </div>

      {/* Диалог редактирования события */}
      {eventData && (
        <CreateEventDialog
          open={isEditDialogOpen}
          onOpenChange={setIsEditDialogOpen}
          selectedDate={null}
          event={eventData}
        />
      )}

      {/* Диалог подтверждения удаления */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle>Удалить событие?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="mt-1">
              Вы уверены, что хотите удалить событие{" "}
              <span className="font-semibold text-foreground">
                {eventData?.title || "Событие"}
              </span>
              ? Это действие нельзя отменить. Событие и все записи посещаемости будут удалены безвозвратно.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteEventMutation.isPending}
            >
              {deleteEventMutation.isPending ? "Удаление..." : "Удалить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
