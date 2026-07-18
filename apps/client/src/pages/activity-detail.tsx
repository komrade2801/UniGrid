import { useRoute, Link } from "wouter";
import { ArrowLeft, Users, Check, Calendar, MapPin, Palette, Clock, GraduationCap, Briefcase, Edit, Trash2, Menu, AlertTriangle, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useActivityQuery, useUpdateActivityMutation, useDeleteActivityMutation, useArchiveActivityMutation } from "@/hooks/use-activities";
import { useAssignmentsQuery, useCreateAssignmentMutation } from "@/hooks/use-assignments";
import { useCohortsQuery } from "@/hooks/use-cohorts";
import type { ActivityItem } from "@/hooks/use-activities";
import { useState, useMemo } from "react";
import { useNavigateBack } from "@/hooks/use-navigate-back";
import { PermissionGate } from "@/components/permission-gate";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import type { Location } from "@shared/schema";
import { format } from "date-fns";
import { ru } from "date-fns/locale/ru";
import { RRule } from "rrule";
import type { ScheduleConfig } from "@/components/schedule-builder";
import type { ParticipantResponse } from "@/lib/api-participants";
import { ActivityParticipantsDialog } from "@/components/activity-participants-dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScheduleBuilder } from "@/components/schedule-builder";

// Тип для участника группы из API
type CohortMember = {
  id: string; // organizationMembers.id
  userId: string;
  fullName: string;
  email: string | null;
  avatarUrl: string | null;
  addedAt: string;
};

// Тип для назначения из API
type AssignmentResponse = {
  id: string;
  activityId: string;
  activityName: string | null;
  locationName: string | null;
  memberId: string | null;
  memberName: string | null;
  participantGroupId: string | null;
  groupName: string | null;
  createdAt: string;
};

// ActivityItem уже содержит locationName из JOIN

// Схема валидации для формы тренировки
const activityFormSchema = z.object({
  name: z.string().min(1, "Название тренировки обязательно"),
  description: z.string().optional(),
  locationId: z.string().uuid().optional().or(z.literal("")),
  color: z.string().optional(),
  scheduleConfig: z.any().optional(),
});

type ActivityFormData = z.infer<typeof activityFormSchema>;

export default function ActivityDetail() {
  const [match, params] = useRoute("/activities/:id");
  const activityId = params?.id;

  const { data: activity, isLoading: activityLoading } = useActivityQuery(activityId || "");
  const { data: assignments = [] } = useAssignmentsQuery({ activityId: activityId || "" }) as { data?: AssignmentResponse[] };
  const { data: cohorts = [] } = useCohortsQuery();
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });
  const { data: allParticipants = [] } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: async () => {
      const { getParticipants } = await import("@/lib/api-participants");
      return getParticipants();
    },
  });

  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isParticipantsDialogOpen, setIsParticipantsDialogOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<{ message: string; details?: string } | null>(null);
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig | null>(null);
  const [activeTab, setActiveTab] = useState<"basic" | "schedule">("basic");
  const [locationPopoverOpen, setLocationPopoverOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createAssignmentMutation = useCreateAssignmentMutation();
  const updateActivityMutation = useUpdateActivityMutation();
  const deleteActivityMutation = useDeleteActivityMutation();
  const archiveActivityMutation = useArchiveActivityMutation();
  const goBack = useNavigateBack("/activities");

  // Получаем группы из назначений (до условных возвратов, но используем данные)
  const cohortAssignments = (assignments || []).filter((a: AssignmentResponse) => a.participantGroupId);
  const assignedCohorts = cohortAssignments.map((assignment: AssignmentResponse) => {
    const cohort = cohorts.find((c) => c.id === assignment.participantGroupId);
    return cohort ? { ...cohort, assignmentId: assignment.id } : null;
  }).filter((c): c is NonNullable<typeof c> => c !== null);

  // Получаем участников всех назначенных групп
  const cohortIds = assignedCohorts.map((c) => c.id);
  
  // Используем useQueries для динамических запросов (ВАЖНО: до условных возвратов!)
  const cohortMembersQueries = useQueries({
    queries: cohortIds.map((cohortId) => ({
      queryKey: ["cohorts", cohortId, "members"],
      queryFn: async () => {
        const { client } = await import("@/lib/api");
        const response = await (client as any).api.cohorts[":id"].members.$get({
          param: { id: cohortId },
        });
        if (!response.ok) {
          throw new Error("Failed to fetch cohort members");
        }
        return await response.json() as CohortMember[];
      },
      enabled: !!cohortId,
    })),
  });

  // Собираем всех участников из групп (ПЕРЕД условными возвратами!)
  const allCohortMembers = useMemo(() => {
    const members: CohortMember[] = [];
    cohortMembersQueries.forEach((query) => {
      if (query.data && Array.isArray(query.data)) {
        members.push(...query.data);
      }
    });
    return members;
  }, [cohortMembersQueries]);

  // Получаем всех сотрудников (тренеров): напрямую присоединенные + из групп
  // Вычисляем это до условных возвратов, но используем данные только если activity существует
  const directStaffAssignments = (assignments || []).filter((a: AssignmentResponse) => a.memberId);
  const directStaff = directStaffAssignments.map((assignment: AssignmentResponse) => {
    const participant = allParticipants.find((p: ParticipantResponse) => p.id === assignment.memberId);
    if (!participant) return null;
    const roleName = typeof participant.role === 'string' ? participant.role : (participant.role as any)?.name || "";
    // Фильтруем только сотрудников (не Student)
    if (roleName === "Student") return null;
    return { ...participant, assignmentId: assignment.id, source: "direct" as const };
  }).filter((p: (ParticipantResponse & { assignmentId: string; source: "direct" }) | null): p is ParticipantResponse & { assignmentId: string; source: "direct" } => p !== null);

  // Получаем всех учеников, присоединенных напрямую
  const directStudents = directStaffAssignments.map((assignment: AssignmentResponse) => {
    const participant = allParticipants.find((p: ParticipantResponse) => p.id === assignment.memberId);
    if (!participant) return null;
    const roleName = typeof participant.role === 'string' ? participant.role : (participant.role as any)?.name || "";
    // Фильтруем только учеников
    if (roleName !== "Student") return null;
    return { ...participant, assignmentId: assignment.id, source: "direct" as const };
  }).filter((p: (ParticipantResponse & { assignmentId: string; source: "direct" }) | null): p is ParticipantResponse & { assignmentId: string; source: "direct" } => p !== null);

  // Сотрудники из групп (тип "staff" или "mixed")
  const staffCohorts = assignedCohorts.filter((c) => 
    c.type === "staff" || c.type === "mixed"
  );
  const staffFromCohorts = useMemo(() => {
    const staff: (ParticipantResponse & { source: string })[] = [];
    
    allCohortMembers.forEach((member: CohortMember) => {
      const participant = allParticipants.find((p: ParticipantResponse) => p.id === member.id);
      if (participant) {
        const roleName = typeof participant.role === 'string' ? participant.role : (participant.role as any)?.name || "";
        if (["Owner", "Admin", "Trainer"].includes(roleName)) {
          const cohort = staffCohorts.find((c) => {
            const cohortIndex = cohortIds.indexOf(c.id);
            if (cohortIndex >= 0 && cohortIndex < cohortMembersQueries.length) {
              const query = cohortMembersQueries[cohortIndex];
              return (query.data as CohortMember[] | undefined)?.some((m: CohortMember) => m.id === member.id);
            }
            return false;
          });
          if (cohort && !staff.some(s => s.id === participant.id)) {
            staff.push({ ...participant, source: `cohort:${cohort.name}` });
          }
        }
      }
    });
    return staff;
  }, [allCohortMembers, allParticipants, staffCohorts, cohortIds, cohortMembersQueries]);

  // Объединяем всех сотрудников
  const allStaff = useMemo(() => {
    const combined: (ParticipantResponse & { source: string })[] = [...directStaff, ...staffFromCohorts];
    const unique = new Map<string, ParticipantResponse & { source: string }>();
    combined.forEach((s) => {
      if (!unique.has(s.id)) {
        unique.set(s.id, s);
      }
    });
    return Array.from(unique.values());
  }, [directStaff, staffFromCohorts]);

  // Получаем всех учеников из групп
  const studentsFromCohorts = useMemo(() => {
    const students: (ParticipantResponse & { source: string })[] = [];
    
    allCohortMembers.forEach((member: CohortMember) => {
      const participant = allParticipants.find((p: ParticipantResponse) => p.id === member.id);
      if (participant) {
        const roleName = typeof participant.role === 'string' ? participant.role : (participant.role as any)?.name || "";
        if (roleName === "Student") {
          const cohort = assignedCohorts.find((c) => {
            const cohortIndex = cohortIds.indexOf(c.id);
            if (cohortIndex >= 0 && cohortIndex < cohortMembersQueries.length) {
              const query = cohortMembersQueries[cohortIndex];
              return (query.data as CohortMember[] | undefined)?.some((m: CohortMember) => m.id === member.id);
            }
            return false;
          });
          if (cohort && !students.some(s => s.id === participant.id)) {
            const cohortName = typeof cohort === 'object' && 'name' in cohort ? cohort.name : "";
            students.push({ ...participant, source: `cohort:${cohortName}` });
          }
        }
      }
    });
    return students;
  }, [allCohortMembers, allParticipants, assignedCohorts, cohortIds, cohortMembersQueries]);

  // Объединяем всех учеников (напрямую присоединенные + из групп)
  const allStudents = useMemo(() => {
    const combined: (ParticipantResponse & { source: string })[] = [...directStudents, ...studentsFromCohorts];
    const unique = new Map<string, ParticipantResponse & { source: string }>();
    combined.forEach((s) => {
      if (!unique.has(s.id)) {
        unique.set(s.id, s);
      }
    });
    return Array.from(unique.values());
  }, [directStudents, studentsFromCohorts]);

  const form = useForm<ActivityFormData>({
    resolver: zodResolver(activityFormSchema),
    defaultValues: {
      name: "",
      description: "",
      locationId: "",
      color: "",
      scheduleConfig: null,
    },
  });


  const handleEdit = () => {
    if (!activity) return;
    const materials = activity.materials as { description?: string; color?: string } | null;
    const schedule = activity.scheduleConfig as ScheduleConfig | null;
    setScheduleConfig(schedule || null);
    form.reset({
      name: activity.name,
      description: materials?.description || "",
      locationId: activity.defaultLocationId || "",
      color: materials?.color || "",
      scheduleConfig: schedule || null,
    });
    setIsEditDialogOpen(true);
  };

  const handleDelete = () => {
    setIsDeleteDialogOpen(true);
    setDeleteError(null);
  };

  const confirmDelete = () => {
    if (!activity) return;
    deleteActivityMutation.mutate(activity.id, {
      onSuccess: () => {
        toast({ title: "Тренировка удалена" });
        setIsDeleteDialogOpen(false);
        goBack();
      },
      onError: (error: any) => {
        if (error.message?.includes("DEPENDENCY_EXISTS_SUGGEST_ARCHIVE")) {
          setDeleteError({
            message: "Невозможно удалить тренировку, так как она имеет платежи или отмеченную посещаемость.",
            details: "Вы можете архивировать её, чтобы скрыть из списков, но сохранить данные."
          });
        } else {
          toast({ 
            title: "Ошибка удаления", 
            description: error.message || "Не удалось удалить тренировку",
            variant: "destructive" 
          });
        }
      }
    });
  };

  const handleArchive = () => {
    if (!activity) return;
    archiveActivityMutation.mutate(activity.id, {
      onSuccess: () => {
        toast({ title: "Тренировка архивирована" });
        setIsDeleteDialogOpen(false);
      },
      onError: (error: any) => {
        toast({ 
          title: "Ошибка архивации", 
          description: error.message,
          variant: "destructive" 
        });
      }
    });
  };

  const handleSubmit = async (data: ActivityFormData) => {
    if (!activity) return;
    const payload = {
      name: data.name,
      defaultLocationId: data.locationId || null,
      materials: {
        description: data.description,
        color: data.color || undefined,
      },
      scheduleConfig: scheduleConfig || {},
    };

    updateActivityMutation.mutate(
      { id: activity.id, data: payload },
      {
        onSuccess: async () => {
          // Инвалидируем все события, связанные с этой Activity
          // Это обновит список участников во всех карточках событий
          await queryClient.invalidateQueries({ queryKey: ["events"] });
          // Инвалидируем все attendance запросы для событий этой Activity
          await queryClient.invalidateQueries({ 
            queryKey: ["/api/attendance/events"],
            exact: false 
          });
          // Принудительно обновляем данные
          await queryClient.refetchQueries({ queryKey: ["events"] });
          
          toast({ title: "Тренировка обновлена" });
          setIsEditDialogOpen(false);
          form.reset();
        },
        onError: (error) => {
          toast({ 
            title: "Ошибка обновления", 
            description: error.message,
            variant: "destructive" 
          });
        }
      }
    );
  };

  const handleParticipants = () => {
    setIsParticipantsDialogOpen(true);
  };

  if (activityLoading) {
    return <div className="p-8">Загрузка...</div>;
  }

  if (!activity) {
    return <div className="p-8">Тренировка не найдена</div>;
  }

  // Helper to get material description and color
  const materials = activity.materials as { description?: string; color?: string } | null;
  const materialDesc = materials?.description || "";
  const activityColor = materials?.color || "#6366f1";
  
  // Получаем локацию: сначала из ответа API (locationName из JOIN), затем из массива локаций
  const locationName = activity.locationName || locations.find(l => l.id === activity.defaultLocationId)?.name;
  
  // Парсим расписание
  const activityScheduleConfig = activity.scheduleConfig as ScheduleConfig | null;
  let scheduleInfo = null;
  if (activityScheduleConfig?.rrule) {
    try {
      const rule = RRule.fromString(activityScheduleConfig.rrule);
      // Получаем дни недели из опций правила
      const ruleOptions = rule.options;
      const days = ruleOptions.byweekday || [];
      const dayNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
      // byweekday может быть массивом чисел или объектов RRule.weekday
      const selectedDays = days.map((d: any) => {
        const dayIndex = typeof d === 'number' ? d : (d?.weekday ?? d);
        return dayNames[dayIndex] || "";
      }).filter(Boolean).join(", ");
      
      // Вычисляем время окончания
      const startTime = activityScheduleConfig.startTime || "00:00";
      const durationMinutes = activityScheduleConfig.durationMinutes || 60;
      const [startHours, startMinutes] = startTime.split(":").map(Number);
      const startTotalMinutes = startHours * 60 + startMinutes;
      const endTotalMinutes = startTotalMinutes + durationMinutes;
      const endHours = Math.floor(endTotalMinutes / 60) % 24;
      const endMinutes = endTotalMinutes % 60;
      const endTime = `${endHours.toString().padStart(2, "0")}:${endMinutes.toString().padStart(2, "0")}`;
      
      scheduleInfo = {
        days: selectedDays,
        duration: durationMinutes,
        startTime: startTime,
        endTime: endTime,
        dtstart: activityScheduleConfig.dtstart ? new Date(activityScheduleConfig.dtstart) : null,
      };
    } catch (e) {
      console.error("Error parsing schedule config:", e);
      // ignore
    }
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <Button 
            variant="ghost" 
            size="icon"
            onClick={goBack}
            className="shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3 flex-wrap">
              {activityColor && (
                <div 
                  className="w-4 h-4 rounded-full border border-border shrink-0"
                  style={{ backgroundColor: activityColor }}
                />
              )}
              <h1 className="text-2xl sm:text-3xl font-bold truncate">{activity.name}</h1>
              {activity.isArchived && (
                <Badge variant="secondary" className="shrink-0">Архивная</Badge>
              )}
            </div>
            {materialDesc && (
              <p className="text-muted-foreground mt-1 truncate">{materialDesc}</p>
            )}
          </div>
        </div>
        {/* Кнопки действий - десктопная версия */}
        <div className="hidden lg:flex gap-2 shrink-0">
          <Button
            onClick={handleParticipants}
            data-testid="button-participants"
          >
            <Users className="h-4 w-4 mr-2" />
            Участники
          </Button>
          <PermissionGate permission="groups.edit">
            <Button
              variant="outline"
              onClick={handleEdit}
              data-testid="button-edit-activity"
            >
              <Edit className="h-4 w-4 mr-2" />
              Редактировать
            </Button>
          </PermissionGate>
          <PermissionGate permission="groups.delete">
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteActivityMutation.isPending}
              data-testid="button-delete-activity"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Удалить
            </Button>
          </PermissionGate>
        </div>
        {/* Выпадающее меню - мобильная версия */}
        <div className="lg:hidden shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" data-testid="button-menu">
                <Menu className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleParticipants} data-testid="menu-item-participants">
                <Users className="h-4 w-4 mr-2" />
                Участники
              </DropdownMenuItem>
              <PermissionGate permission="groups.edit">
                <DropdownMenuItem onClick={handleEdit} data-testid="menu-item-edit">
                  <Edit className="h-4 w-4 mr-2" />
                  Редактировать
                </DropdownMenuItem>
              </PermissionGate>
              <PermissionGate permission="groups.delete">
                <DropdownMenuItem 
                  onClick={handleDelete} 
                  disabled={deleteActivityMutation.isPending}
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

      <div className="grid gap-6 md:grid-cols-2">
        {/* Первая строка: Основная информация и Группы */}
        <Card>
          <CardHeader>
            <CardTitle>Основная информация</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="font-medium text-sm text-muted-foreground mb-1 flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                Локация по умолчанию
              </div>
              <div>
                {locationName ? (
                   <Badge variant="outline">{locationName}</Badge> 
                ) : (
                  <span className="text-muted-foreground">Не указана</span>
                )}
              </div>
            </div>
            
            {activityColor && (
              <div>
                <div className="font-medium text-sm text-muted-foreground mb-1 flex items-center gap-2">
                  <Palette className="h-4 w-4" />
                  Цвет
                </div>
                <div className="flex items-center gap-2">
                  <div 
                    className="w-8 h-8 rounded border border-border"
                    style={{ backgroundColor: activityColor }}
                  />
                  <span className="text-sm font-mono">{activityColor}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Группы
            </CardTitle>
          </CardHeader>
          <CardContent>
            {assignedCohorts.length === 0 ? (
              <div className="text-muted-foreground text-center py-4 text-sm">
                Нет назначенных групп
              </div>
            ) : (
              <div className="space-y-2">
                {assignedCohorts.map((cohort: any) => (
                  <Link key={cohort.id} href={`/cohorts/${cohort.id}`}>
                    <div className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors">
                      <div className="flex items-center gap-3">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">{cohort.name}</span>
                      </div>
                      <Badge variant="outline" className="text-xs">
                        {cohort.type === "staff" ? "персонал" : cohort.type === "students" ? "учебная" : cohort.type === "mixed" ? "смешанная" : cohort.type}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Вторая строка: Расписание на всю ширину */}
        {scheduleInfo && (
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Расписание
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-[10px] items-start justify-between">
                {scheduleInfo.startTime && (
                  <div className="flex-shrink-0">
                    <div className="font-medium text-sm text-muted-foreground mb-1 flex items-center gap-2">
                      <Clock className="h-4 w-4" />
                      Время начала
                    </div>
                    <span className="text-lg font-semibold">{scheduleInfo.startTime}</span>
                  </div>
                )}
                {scheduleInfo.endTime && (
                  <div className="flex-shrink-0">
                    <div className="font-medium text-sm text-muted-foreground mb-1 flex items-center gap-2">
                      <Clock className="h-4 w-4" />
                      Время окончания
                    </div>
                    <span className="text-lg font-semibold">{scheduleInfo.endTime}</span>
                  </div>
                )}
                <div className="flex-shrink-0">
                  <div className="font-medium text-sm text-muted-foreground mb-1">Дни недели</div>
                  <Badge variant="outline">{scheduleInfo.days}</Badge>
                </div>
                <div className="flex-shrink-0">
                  <div className="font-medium text-sm text-muted-foreground mb-1 flex items-center gap-2">
                    <Clock className="h-4 w-4" />
                    Длительность
                  </div>
                  <span>{scheduleInfo.duration} минут</span>
                </div>
                
                {scheduleInfo.dtstart && (
                  <div className="flex-shrink-0">
                    <div className="font-medium text-sm text-muted-foreground mb-1">Дата начала действия</div>
                    <span>{format(scheduleInfo.dtstart, "d MMMM yyyy", { locale: ru })}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Третья строка: Сотрудники и Ученики */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Briefcase className="h-5 w-5" />
              Сотрудники
            </CardTitle>
            <CardDescription>
              Все сотрудники, назначенные на эту тренировку
            </CardDescription>
          </CardHeader>
          <CardContent>
            {allStaff.length === 0 ? (
              <div className="text-muted-foreground text-center py-4 text-sm">
                Нет назначенных сотрудников
              </div>
            ) : (
              <ScrollArea className="h-[200px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Имя</TableHead>
                      <TableHead>Роль</TableHead>
                      <TableHead className="text-right">Источник</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allStaff.map((staff) => (
                      <TableRow key={staff.id}>
                        <TableCell className="font-medium">
                          {staff.fullName || staff.email}
                        </TableCell>
                        <TableCell>
                          {staff.role && (
                            <Badge variant="outline" className="text-xs">
                              {typeof staff.role === 'string' ? staff.role : (staff.role as any)?.name || ""}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {staff.source === "direct" ? "Напрямую" : staff.source.replace("cohort:", "Группа: ")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5" />
              Ученики
            </CardTitle>
            <CardDescription>
              Все ученики, назначенные на эту тренировку
            </CardDescription>
          </CardHeader>
          <CardContent>
            {allStudents.length === 0 ? (
              <div className="text-muted-foreground text-center py-4 text-sm">
                Нет назначенных учеников
              </div>
            ) : (
              <ScrollArea className="h-[200px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Имя</TableHead>
                      <TableHead className="text-right">Источник</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allStudents.map((student) => (
                      <TableRow key={student.id}>
                        <TableCell className="font-medium">
                          {student.fullName || student.email}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {student.source === "direct" ? "Напрямую" : student.source.replace("cohort:", "Группа: ")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>


      {/* Диалог редактирования тренировки */}
      {activity && (
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Редактировать тренировку</DialogTitle>
              <DialogDescription>
                Внесите изменения в данные тренировки
              </DialogDescription>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 px-1">
                <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "basic" | "schedule")} className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="basic">Основное</TabsTrigger>
                    <TabsTrigger value="schedule">Расписание</TabsTrigger>
                  </TabsList>
                  <TabsContent value="basic" className="space-y-4 px-1">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Название тренировки <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="Например: Йога для начинающих" />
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
                              placeholder="Описание программы, необходимые материалы и т.д."
                              rows={4}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="locationId"
                      render={({ field }) => (
                        <FormItem className="flex flex-col">
                          <FormLabel>Локация по умолчанию</FormLabel>
                          <Popover open={locationPopoverOpen} onOpenChange={setLocationPopoverOpen}>
                            <PopoverTrigger asChild>
                              <FormControl>
                                <Button
                                  variant="outline"
                                  role="combobox"
                                  className={cn(
                                    "w-full justify-between",
                                    !field.value && "text-muted-foreground"
                                  )}
                                >
                                  {field.value
                                    ? locations.find((location) => location.id === field.value)?.name
                                    : "Выберите локацию"}
                                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                </Button>
                              </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                              <Command>
                                <CommandInput placeholder="Поиск локации..." />
                                <CommandList>
                                  <CommandEmpty>Локации не найдены</CommandEmpty>
                                  <CommandGroup>
                                    <CommandItem
                                      value=""
                                      onSelect={() => {
                                        field.onChange("");
                                        setLocationPopoverOpen(false);
                                      }}
                                    >
                                      <Check
                                        className={cn(
                                          "mr-2 h-4 w-4",
                                          field.value === "" ? "opacity-100" : "opacity-0"
                                        )}
                                      />
                                      <span>Не указана</span>
                                    </CommandItem>
                                    {locations.map((location) => (
                                      <CommandItem
                                        key={location.id}
                                        value={location.name}
                                        onSelect={() => {
                                          field.onChange(location.id);
                                          setLocationPopoverOpen(false);
                                        }}
                                      >
                                        <Check
                                          className={cn(
                                            "mr-2 h-4 w-4",
                                            field.value === location.id ? "opacity-100" : "opacity-0"
                                          )}
                                        />
                                        <MapPin className="mr-2 h-4 w-4" />
                                        <span>{location.name}</span>
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                </CommandList>
                              </Command>
                            </PopoverContent>
                          </Popover>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="color"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Цвет</FormLabel>
                          <FormControl>
                            <div className="flex items-center gap-2">
                              <Input
                                type="color"
                                value={field.value || "#6366f1"}
                                onChange={(e) => field.onChange(e.target.value)}
                                className="w-16 h-9 p-1 cursor-pointer"
                              />
                              <Input
                                type="text"
                                placeholder="#6366f1"
                                value={field.value || ""}
                                onChange={(e) => field.onChange(e.target.value)}
                                className="flex-1"
                              />
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </TabsContent>
                  <TabsContent value="schedule" className="space-y-4 max-h-[60vh] overflow-y-auto px-2">
                    <ScheduleBuilder
                      value={scheduleConfig || undefined}
                      onChange={(config) => {
                        setScheduleConfig(config);
                        form.setValue("scheduleConfig", config || null);
                      }}
                    />
                  </TabsContent>
                </Tabs>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsEditDialogOpen(false);
                      form.reset();
                    }}
                  >
                    Отмена
                  </Button>
                  <Button type="submit" disabled={updateActivityMutation.isPending}>
                    Сохранить
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      )}

      {/* Диалог подтверждения удаления */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle>
                {deleteError ? "Невозможно удалить тренировку" : "Удалить тренировку?"}
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="mt-1">
              {deleteError ? (
                <div className="flex flex-col gap-2 text-foreground">
                  <span className="font-medium text-destructive">{deleteError.message}</span>
                  <span className="text-muted-foreground">{deleteError.details}</span>
                </div>
              ) : (
                <>
                  Вы уверены, что хотите удалить тренировку{" "}
                  <span className="font-semibold text-foreground">
                    {activity?.name || "Тренировка"}
                  </span>
                  ? Это действие нельзя отменить. Тренировка будет удалена безвозвратно.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setDeleteError(null);
            }}>
              Отмена
            </AlertDialogCancel>
            {deleteError ? (
              <Button 
                onClick={handleArchive} 
                variant="secondary"
                disabled={archiveActivityMutation.isPending}
              >
                {archiveActivityMutation.isPending ? "Архивирование..." : "Архивировать вместо удаления"}
              </Button>
            ) : (
              <AlertDialogAction
                onClick={confirmDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deleteActivityMutation.isPending}
              >
                {deleteActivityMutation.isPending ? "Удаление..." : "Удалить"}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Диалог управления участниками */}
      <ActivityParticipantsDialog
        open={isParticipantsDialogOpen}
        onOpenChange={(open) => {
          setIsParticipantsDialogOpen(open);
        }}
        activity={activity}
        onUpdate={async () => {
          // Инвалидируем кеши после обновления
          if (activity) {
            queryClient.invalidateQueries({ queryKey: ["assignments", activity.id] });
            queryClient.invalidateQueries({ queryKey: ["activities", activity.id] });
            queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
            queryClient.invalidateQueries({ queryKey: ["/api/cohorts"] });
            // Инвалидируем все события этой Activity для обновления списка участников
            await queryClient.invalidateQueries({ queryKey: ["events"] });
            await queryClient.invalidateQueries({ 
              queryKey: ["/api/attendance/events"],
              exact: false 
            });
            await queryClient.refetchQueries({ queryKey: ["events"] });
          }
        }}
      />
    </div>
  );
}
