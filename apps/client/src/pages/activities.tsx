import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueries } from "@tanstack/react-query";
import { Plus, Edit, Trash2, DollarSign, AlertTriangle, Check, ChevronsUpDown, MapPin, Archive, Users, UserPlus, X, User, Search, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { useLocation, Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type Location } from "@shared/schema";
import type { ActivityItem } from "@/hooks/use-activities";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RRule } from "rrule";
import { ScheduleBuilder, type ScheduleConfig } from "@/components/schedule-builder";
import { 
  useActivitiesQuery, 
  useCreateActivityMutation, 
  useUpdateActivityMutation, 
  useDeleteActivityMutation, 
  useArchiveActivityMutation 
} from "@/hooks/use-activities";
import { ActivityCohortAssignment } from "@/components/activity-cohort-assignment";
import { ActivityParticipantsDialog } from "@/components/activity-participants-dialog";
import { useAssignmentsQuery, useCreateAssignmentMutation, useDeleteAssignmentMutation } from "@/hooks/use-assignments";
import type { ParticipantResponse } from "@/lib/api-participants";
import { getParticipants } from "@/lib/api-participants";

// ActivityItem уже включает locationName из JOIN
import { queryClient } from "@/lib/queryClient";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useCan, useRole } from "@/hooks/use-permissions";
import { PermissionGate } from "@/components/permission-gate";

// Схема валидации для формы тренировки
const activityFormSchema = z.object({
  name: z.string().min(1, "Название тренировки обязательно"),
  description: z.string().optional(),
  locationId: z.string().uuid("Выберите локацию"), // Локация обязательна всегда
  color: z.string().optional(), // Цвет в формате hex (#RRGGBB)
  scheduleConfig: z.any().optional(), // JSONB может быть любым объектом
  // Персонал и участники управляются через отдельные API (assignments)
});

type ActivityFormData = z.infer<typeof activityFormSchema>;

// Функция для перевода типов групп на русский
const getCohortTypeLabel = (type: string) => {
  switch (type) {
    case "staff":
      return "персонал";
    case "students":
      return "учебная";
    case "mixed":
      return "смешанная";
    default:
      return type;
  }
};


// Короткие названия дней недели (0=Пн, 6=Вс)
const DAY_NAMES_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

/**
 * Извлекает отсортированный массив коротких названий дней недели из scheduleConfig.
 * Поддерживает оба формата: rrule (старый) и daySlots (новый).
 */
function getScheduleDayNames(scheduleConfig: ScheduleConfig | null | undefined): string[] {
  if (!scheduleConfig) return [];

  // Новый формат — daySlots
  if (scheduleConfig.daySlots && scheduleConfig.daySlots.length > 0) {
    const dayIndices = [...new Set(scheduleConfig.daySlots.map((s) => s.dayOfWeek))].sort((a, b) => a - b);
    return dayIndices.map((i) => DAY_NAMES_SHORT[i]).filter(Boolean);
  }

  // Старый формат — rrule
  if (scheduleConfig.rrule) {
    try {
      const rule = RRule.fromString(scheduleConfig.rrule);
      const days = rule.options.byweekday || [];
      const dayIndices = days
        .map((d: any) => (typeof d === "number" ? d : d?.weekday ?? d))
        .filter((d: number) => d >= 0 && d <= 6);
      const uniqueSorted = [...new Set(dayIndices)].sort((a, b) => a - b);
      return uniqueSorted.map((i) => DAY_NAMES_SHORT[i]).filter(Boolean);
    } catch {
      return [];
    }
  }

  return [];
}

/**
 * Страница управления Тренировками
 * Адаптируется под разрешения пользователя через PermissionGate
 */
export default function ActivitiesPage() {
  const [, navigate] = useLocation();
  const [location] = useLocation();
  
  // State for Activities
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityItem | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [activityToDelete, setActivityToDelete] = useState<ActivityItem | null>(null);

  const [showArchived, setShowArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortColumn, setSortColumn] = useState<"name" | "description" | "location" | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig | null>(null);
  const [activeTab, setActiveTab] = useState<"basic" | "schedule">("basic");
  const [selectedTrainerIds, setSelectedTrainerIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  // Разделяем на прямые назначения (редактируемые) и из групп (read-only)
  const [selectedTrainerIdsDirect, setSelectedTrainerIdsDirect] = useState<string[]>([]);
  const [selectedStudentIdsDirect, setSelectedStudentIdsDirect] = useState<string[]>([]);
  const [selectedCohortIds, setSelectedCohortIds] = useState<string[]>([]);
  const [trainerSearchOpen, setTrainerSearchOpen] = useState(false);
  const [studentSearchOpen, setStudentSearchOpen] = useState(false);
  const [cohortSearchOpen, setCohortSearchOpen] = useState(false);
  const [trainerSearchQuery, setTrainerSearchQuery] = useState("");
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const [participantsDialogOpen, setParticipantsDialogOpen] = useState(false);
  const [activityForParticipants, setActivityForParticipants] = useState<ActivityItem | null>(null);
  const { toast } = useToast();
  
  // Ref для отслеживания ручных изменений пользователя
  const isManualChangeRef = useRef(false);
  const prevAssignmentsRef = useRef<string>("");
  const isMobile = useIsMobile();
  const role = useRole();
  const queryClient = useQueryClient();

  // Разрешения определяют доступные действия
  // Используем те же разрешения groups.* пока не мигрируем полностью роли
  const canCreate = useCan("groups.create");
  const canEdit = useCan("groups.edit");
  const canDelete = useCan("groups.delete");
  const canViewFinances = useCan("finances.viewPayments");

  // Загружаем тренировки
  const { data: allActivities = [], isLoading: activitiesLoading } = useActivitiesQuery();

  // Загружаем локации для выбора (нужно до filteredActivities)
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });

  // Фильтруем: скрываем архивные, если чекбокс не отмечен
  const filteredActivities = useMemo(() => {
    let filtered = showArchived 
      ? allActivities 
      : allActivities.filter((a) => !a.isArchived);
    
    // Применяем поиск
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter((activity) => {
        const materials = activity.materials as { description?: string } | null;
        const locationName = locations.find(l => l.id === activity.defaultLocationId)?.name || "";
        return (
          activity.name.toLowerCase().includes(query) ||
          (materials?.description?.toLowerCase().includes(query) || false) ||
          locationName.toLowerCase().includes(query)
        );
      });
    }
    
    // Применяем сортировку
    if (sortColumn) {
      filtered = [...filtered].sort((a, b) => {
        let aValue: string;
        let bValue: string;
        
        if (sortColumn === "name") {
          aValue = a.name;
          bValue = b.name;
        } else if (sortColumn === "description") {
          const aMaterials = a.materials as { description?: string } | null;
          const bMaterials = b.materials as { description?: string } | null;
          aValue = aMaterials?.description || "";
          bValue = bMaterials?.description || "";
        } else if (sortColumn === "location") {
          const aLocation = locations.find(l => l.id === a.defaultLocationId)?.name || "";
          const bLocation = locations.find(l => l.id === b.defaultLocationId)?.name || "";
          aValue = aLocation;
          bValue = bLocation;
        } else {
          return 0;
        }
        
        const comparison = aValue.localeCompare(bValue, "ru", { sensitivity: "base" });
        return sortDirection === "asc" ? comparison : -comparison;
      });
    }
    
    return filtered;
  }, [allActivities, showArchived, searchQuery, sortColumn, sortDirection, locations]);
  
  const activities = filteredActivities;
  
  // Подсчитываем архивные
  const archivedCount = allActivities.filter((a) => a.isArchived).length;

  // Загружаем участников для выбора тренеров
  const { data: allParticipants = [] } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: getParticipants,
  });

  // Фильтруем тренеров (Owner, Admin, Trainer) - мемоизируем для предотвращения лишних ререндеров
  const trainers = useMemo(() => {
    return allParticipants.filter((p: ParticipantResponse) => {
      const roleName = typeof p.role === 'string' ? p.role : "";
      return ["Owner", "Admin", "Trainer"].includes(roleName);
    });
  }, [allParticipants]);
  
  // Фильтруем учеников (Student) - мемоизируем для предотвращения лишних ререндеров
  const students = useMemo(() => {
    return allParticipants.filter((p: ParticipantResponse) => {
      const roleName = typeof p.role === 'string' ? p.role : "";
      return roleName === "Student";
    });
  }, [allParticipants]);

  // Загружаем группы
  const { data: allCohorts = [] } = useQuery({
    queryKey: ["/api/cohorts"],
  });

  // Загружаем назначения для редактируемой тренировки (только когда диалог открыт и есть редактируемая тренировка)
  const { data: currentAssignments = [] } = useAssignmentsQuery({ 
    activityId: isDialogOpen && editingActivity ? editingActivity.id : "" 
  });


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


  const createMutation = useCreateActivityMutation();
  const updateMutation = useUpdateActivityMutation();
  const deleteMutation = useDeleteActivityMutation();
  const archiveMutation = useArchiveActivityMutation();

  // Автоматическое переключение на вкладку с ошибкой валидации
  // Переключаемся только после попытки отправки формы (isSubmitted)
  useEffect(() => {
    const { errors, isSubmitted } = form.formState;
    
    // Переключаемся только если форма была отправлена и есть ошибки
    if (!isSubmitted || Object.keys(errors).length === 0) {
      return;
    }
    
    // Приоритет: сначала проверяем вкладку "Основное" (basic)
    // Поля: name, description, locationId
    if (errors.name || errors.description || errors.locationId) {
      setActiveTab("basic");
      return;
    }
    
    // Затем проверяем вкладку "Расписание" (schedule)
    // Поле: scheduleConfig
    if (errors.scheduleConfig) {
      setActiveTab("schedule");
      return;
    }
  }, [form.formState.errors, form.formState.isSubmitted]);
  const createAssignmentMutation = useCreateAssignmentMutation();
  const deleteAssignmentMutation = useDeleteAssignmentMutation();


  const handleCreateActivity = () => {
    setEditingActivity(null);
    setScheduleConfig(null);
    setSelectedTrainerIds([]);
    setSelectedStudentIds([]);
    setSelectedTrainerIdsDirect([]);
    setSelectedStudentIdsDirect([]);
    
    // Проверяем URL параметры для предзаполнения когорты
    const urlParams = new URLSearchParams(window.location.search);
    const preSelectCohort = urlParams.get('preSelectCohort');
    setSelectedCohortIds(preSelectCohort ? [preSelectCohort] : []);
    
    isManualChangeRef.current = false; // Сбрасываем флаг при открытии диалога
    prevAssignmentsRef.current = ""; // Сбрасываем предыдущие назначения
    form.reset({
      name: "",
      description: "",
      locationId: "",
      color: "",
      scheduleConfig: null,
    });
    setIsDialogOpen(true);
    
    // Очищаем URL параметр после использования
    if (preSelectCohort) {
      const newUrl = location.split('?')[0];
      window.history.replaceState({}, '', newUrl);
    }
  };

  const handleEditActivity = (activity: ActivityItem) => {
    setEditingActivity(activity);
    const materials = activity.materials as { description?: string; color?: string } | null;
    const schedule = activity.scheduleConfig as ScheduleConfig | null;
    setScheduleConfig(schedule || null);
    
    // Сбрасываем выбранные значения - они загрузятся через useAssignmentsQuery
    setSelectedTrainerIds([]);
    setSelectedStudentIds([]);
    setSelectedTrainerIdsDirect([]);
    setSelectedStudentIdsDirect([]);
    setSelectedCohortIds([]);
    isManualChangeRef.current = false; // Сбрасываем флаг при открытии диалога
    prevAssignmentsRef.current = ""; // Сбрасываем предыдущие назначения
    
    form.reset({
      name: activity.name,
      description: materials?.description || "",
      locationId: activity.defaultLocationId || "",
      color: materials?.color || "",
      scheduleConfig: schedule || null,
    });
    setIsDialogOpen(true);
  };

  // Получаем ID назначенных групп для загрузки участников
  const assignedCohortIds = useMemo(() => {
    if (!isDialogOpen || !editingActivity || !currentAssignments.length) return [];
    return currentAssignments
      .filter((a: any) => a.participantGroupId)
      .map((a: any) => a.participantGroupId);
  }, [isDialogOpen, editingActivity, currentAssignments]);

  // Загружаем участников назначенных групп
  const cohortMembersQueries = useQueries({
    queries: assignedCohortIds.map((cohortId: string) => ({
      queryKey: ["cohorts", cohortId, "members"],
      queryFn: async () => {
        const { client } = await import("@/lib/api");
        const response = await (client as any).api.cohorts[":id"].members.$get({
          param: { id: cohortId },
        });
        if (!response.ok) {
          throw new Error("Failed to fetch cohort members");
        }
        return await response.json() as Array<{ id: string; userId: string; fullName: string; email: string | null }>;
      },
      enabled: !!cohortId && isDialogOpen && !!editingActivity,
    })),
  });

  // Извлекаем ID учеников из участников групп
  const studentIdsFromCohorts = useMemo(() => {
    const studentIds: string[] = [];
    cohortMembersQueries.forEach((query) => {
      if (query.data && Array.isArray(query.data)) {
        query.data.forEach((member: { id: string }) => {
          // Проверяем, является ли участник учеником
          const participant = allParticipants.find((p: ParticipantResponse) => p.id === member.id);
          if (participant && typeof participant.role === 'string' && participant.role === "Student") {
            if (!studentIds.includes(member.id)) {
              studentIds.push(member.id);
            }
          }
        });
      }
    });
    return studentIds;
  }, [cohortMembersQueries, allParticipants]);

  // Извлекаем ID сотрудников из участников групп
  const trainerIdsFromCohorts = useMemo(() => {
    const trainerIds: string[] = [];
    cohortMembersQueries.forEach((query) => {
      if (query.data && Array.isArray(query.data)) {
        query.data.forEach((member: { id: string }) => {
          const participant = allParticipants.find((p: ParticipantResponse) => p.id === member.id);
          // Сотрудники - это не Student (Owner, Admin, Trainer)
          if (participant && typeof participant.role === 'string' && participant.role !== "Student") {
            if (!trainerIds.includes(member.id)) {
              trainerIds.push(member.id);
            }
          }
        });
      }
    });
    return trainerIds;
  }, [cohortMembersQueries, allParticipants]);

  // Объединенные списки для отображения (участники из групп + напрямую назначенные)
  const allSelectedStudentIds = useMemo(() => {
    return [...new Set([...studentIdsFromCohorts, ...selectedStudentIdsDirect])];
  }, [studentIdsFromCohorts, selectedStudentIdsDirect]);

  const allSelectedTrainerIds = useMemo(() => {
    return [...new Set([...trainerIdsFromCohorts, ...selectedTrainerIdsDirect])];
  }, [trainerIdsFromCohorts, selectedTrainerIdsDirect]);

  // Мемоизируем отфильтрованные списки доступных участников для предотвращения лишних ререндеров
  const availableTrainers = useMemo(() => {
    return trainers.filter((trainer: ParticipantResponse) => {
      // Скрываем тех, кто уже выбран (из групп или напрямую)
      return !allSelectedTrainerIds.includes(trainer.id);
    });
  }, [trainers, allSelectedTrainerIds]);

  const availableStudents = useMemo(() => {
    return students.filter((student: ParticipantResponse) => {
      // Скрываем тех, кто уже выбран (из групп или напрямую)
      return !allSelectedStudentIds.includes(student.id);
    });
  }, [students, allSelectedStudentIds]);

  // Обновляем выбранные тренеры, ученики и группы при загрузке назначений
  useEffect(() => {
    // Создаем стабильный ключ из назначений для отслеживания изменений
    const assignmentsKey = JSON.stringify(currentAssignments.map((a: any) => ({
      memberId: a.memberId,
      participantGroupId: a.participantGroupId
    })));
    
    // Обновляем только если назначения действительно изменились
    if (assignmentsKey === prevAssignmentsRef.current) {
      return;
    }
    prevAssignmentsRef.current = assignmentsKey;
    
    // Пропускаем обновление, если изменение было сделано вручную
    if (isManualChangeRef.current) {
      isManualChangeRef.current = false;
      return;
    }
    
    if (isDialogOpen && editingActivity && currentAssignments.length > 0) {
      const directTrainerIds = currentAssignments
        .filter((a: any) => a.memberId)
        .map((a: any) => a.memberId);
      
      // Фильтруем только тех, кто не из групп (напрямую назначенные)
      setSelectedTrainerIdsDirect(directTrainerIds.filter((id: string) => !trainerIdsFromCohorts.includes(id)));
      
      const cohortIds = currentAssignments
        .filter((a: any) => a.participantGroupId)
        .map((a: any) => a.participantGroupId);
      
      setSelectedCohortIds(cohortIds);
      
      // Прямо назначенные ученики (фильтруем только тех, кто не из групп)
      const directStudentIds = currentAssignments
        .filter((a: any) => a.memberId)
        .map((a: any) => a.memberId);
      setSelectedStudentIdsDirect(directStudentIds.filter((id: string) => !studentIdsFromCohorts.includes(id)));
    }
  }, [isDialogOpen, editingActivity, currentAssignments, trainerIdsFromCohorts, studentIdsFromCohorts]);

  // Убираем старый useEffect для studentIdsFromCohorts - ученики из групп теперь управляются автоматически
  // через allSelectedStudentIds, который объединяет studentIdsFromCohorts и selectedStudentIdsDirect

  // Сбрасываем флаги при закрытии диалога
  useEffect(() => {
    if (!isDialogOpen) {
      isManualChangeRef.current = false;
      prevAssignmentsRef.current = "";
    }
  }, [isDialogOpen]);

  // Автоматически открываем диалог при монтировании, если есть параметр preSelectCohort
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const preSelectCohort = urlParams.get('preSelectCohort');
    if (preSelectCohort && !isDialogOpen) {
      // Используем setTimeout, чтобы избежать проблем с зависимостями
      setTimeout(() => {
        handleCreateActivity();
      }, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDeleteClick = (activity: ActivityItem) => {
    setActivityToDelete(activity);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (activityToDelete) {
      deleteMutation.mutate(activityToDelete.id, {
        onSuccess: () => {
          toast({ title: "Тренировка удалена" });
          setDeleteDialogOpen(false);
          setActivityToDelete(null);
        },
        onError: (error: any) => {
          // Check for dependency error (409)
          if (error.errorCode === "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE" || error.message?.includes("DEPENDENCY_EXISTS_SUGGEST_ARCHIVE")) {
            const details = typeof error.details === "object" 
              ? `Найдено ${error.details.paymentsCount || 0} платежей и ${error.details.realAttendanceCount || 0} записей посещаемости.`
              : "";
            
            toast({ 
              title: "Невозможно удалить тренировку", 
              description: `${error.message || "Тренировка имеет платежи или отмеченную посещаемость."} ${details} Используйте архивацию вместо удаления.`,
              variant: "destructive",
              duration: 6000
            });
            // Закрываем диалог при ошибке
            setDeleteDialogOpen(false);
            setActivityToDelete(null);
          } else {
            toast({ 
              title: "Ошибка удаления", 
              description: error.message || "Не удалось удалить тренировку",
              variant: "destructive" 
            });
          }
        }
      });
    }
  };

  const handleArchive = () => {
    if (activityToDelete) {
      archiveMutation.mutate(activityToDelete.id, {
        onSuccess: () => {
          toast({ title: "Тренировка архивирована" });
          setDeleteDialogOpen(false);
          setActivityToDelete(null);
        },
        onError: (error: any) => {
          toast({ 
            title: "Ошибка архивации", 
            description: error.message,
            variant: "destructive" 
          });
        }
      });
    }
  };

  const handleSubmit = async (data: ActivityFormData) => {
    const payload = {
      name: data.name,
      defaultLocationId: data.locationId || null,
      materials: {
        description: data.description,
        color: data.color || undefined,
      },
      scheduleConfig: scheduleConfig || {},
    };

    if (editingActivity) {
      updateMutation.mutate(
        { id: editingActivity.id, data: payload },
        {
          onSuccess: async (updatedActivity: any) => {
            // Обновляем назначения (тренеры и группы)
            await updateAssignments(editingActivity.id);
            
            // Инвалидируем кеш событий, так как изменение расписания пересоздает события
            await queryClient.invalidateQueries({ queryKey: ["events"] });
            // Инвалидируем все attendance запросы для событий этой Activity
            await queryClient.invalidateQueries({ 
              queryKey: ["/api/attendance/events"],
              exact: false 
            });
            await queryClient.invalidateQueries({ queryKey: ["activities"] });
            await queryClient.invalidateQueries({ queryKey: ["activities", editingActivity.id] });
            // Принудительно обновляем данные
            await queryClient.refetchQueries({ queryKey: ["events"] });
            
            // Формируем сообщение об успешном обновлении с информацией о событиях
            const hasSchedule = scheduleConfig?.rrule || scheduleConfig?.daySlots?.length;
            let toastMessage = "Тренировка обновлена";
            let toastDescription: string | undefined;
            
            if (hasSchedule && updatedActivity.eventsGenerated !== undefined) {
              const eventsCount = updatedActivity.eventsGenerated ?? 0;
              const deletedCount = updatedActivity.eventsDeleted ?? 0;
              const canceledCount = updatedActivity.eventsCanceled ?? 0;
              
              const parts: string[] = [];
              if (deletedCount > 0) {
                parts.push(`удалено ${deletedCount} событий`);
              }
              if (canceledCount > 0) {
                parts.push(`отменено ${canceledCount} событий с платежами`);
              }
              if (eventsCount > 0) {
                parts.push(`сгенерировано ${eventsCount} новых событий`);
              }
              
              if (parts.length > 0) {
                toastDescription = parts.join(", ");
              } else if (updatedActivity.warning) {
                toastDescription = updatedActivity.warning;
              }
            } else if (updatedActivity.warning) {
              toastDescription = updatedActivity.warning;
            }
            
            if (updatedActivity.warning) {
              toast({ 
                title: toastMessage, 
                description: toastDescription,
                variant: "default"
              });
            } else if (toastDescription) {
              toast({ 
                title: toastMessage, 
                description: toastDescription
              });
            } else {
              toast({ title: toastMessage });
            }
            
            setIsDialogOpen(false);
            setEditingActivity(null);
            form.reset();
            setSelectedTrainerIds([]);
            setSelectedStudentIds([]);
            setSelectedCohortIds([]);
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
    } else {
      createMutation.mutate(payload, {
        onSuccess: async (newActivity: any) => {
          // Создаем назначения (тренеры и группы)
          if (newActivity?.id) {
            await createAssignments(newActivity.id);
          }
          
          // Инвалидируем кеш событий, так как создание тренировки с расписанием генерирует события
          queryClient.invalidateQueries({ queryKey: ["events"] });
          queryClient.invalidateQueries({ queryKey: ["activities"] });
          
          // Формируем сообщение об успешном создании с информацией о событиях
          const hasSchedule = scheduleConfig?.rrule;
          let toastMessage = "Тренировка создана";
          let toastDescription: string | undefined;
          
          if (hasSchedule) {
            const eventsCount = newActivity.eventsGenerated ?? 0;
            if (eventsCount > 0) {
              toastDescription = `Сгенерировано ${eventsCount} событий на ближайшие 30 дней`;
            } else if (newActivity.warning) {
              toastDescription = newActivity.warning;
            }
          }
          
          if (newActivity.warning) {
            toast({ 
              title: toastMessage, 
              description: toastDescription,
              variant: "default"
            });
          } else if (toastDescription) {
            toast({ 
              title: toastMessage, 
              description: toastDescription
            });
          } else {
            toast({ title: toastMessage });
          }
          
          setIsDialogOpen(false);
          form.reset();
          setSelectedTrainerIds([]);
          setSelectedStudentIds([]);
          setSelectedCohortIds([]);
        },
        onError: (error) => {
          toast({ 
            title: "Ошибка создания", 
            description: error.message,
            variant: "destructive" 
          });
        }
      });
    }
  };

  // Создание назначений для новой тренировки
  const createAssignments = async (activityId: string) => {
    const promises: Promise<any>[] = [];
    
    // Добавляем тренеров
    for (const trainerId of selectedTrainerIds) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId: trainerId,
        })
      );
    }
    
    // Добавляем студентов, напрямую привязанных к тренировке
    for (const studentId of selectedStudentIdsDirect) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId: studentId,
        })
      );
    }
    
    // Добавляем группы
    for (const cohortId of selectedCohortIds) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          participantGroupId: cohortId,
        })
      );
    }
    
    await Promise.allSettled(promises);
    
    // Обновляем кеши после создания назначений
    queryClient.invalidateQueries({ queryKey: ["assignments", activityId] });
    queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
    queryClient.invalidateQueries({ queryKey: ["/api/cohorts"] });
    // Обновляем кеши участников групп
    selectedCohortIds.forEach((cohortId) => {
      queryClient.invalidateQueries({ queryKey: ["cohorts", cohortId, "members"] });
    });
    
    // Инвалидируем все события этой Activity для обновления списка участников
    await queryClient.invalidateQueries({ queryKey: ["events"] });
    await queryClient.invalidateQueries({ 
      queryKey: ["/api/attendance/events"],
      exact: false 
    });
    await queryClient.refetchQueries({ queryKey: ["events"] });
  };

  // Обновление назначений для существующей тренировки
  const updateAssignments = async (activityId: string) => {
    // Получаем текущие назначения
    const currentDirectTrainerIds = currentAssignments
      .filter((a: any) => a.memberId && !trainerIdsFromCohorts.includes(a.memberId))
      .map((a: any) => a.memberId);
    const currentDirectStudentIds = currentAssignments
      .filter((a: any) => a.memberId && !studentIdsFromCohorts.includes(a.memberId))
      .map((a: any) => a.memberId);
    const currentCohortIds = currentAssignments
      .filter((a: any) => a.participantGroupId)
      .map((a: any) => a.participantGroupId);
    
    // Собираем все ID групп, которые были или будут назначены (для обновления кешей)
    const allCohortIds = new Set([...currentCohortIds, ...selectedCohortIds]);
    
    // Удаляем назначения, которых больше нет
    for (const assignment of currentAssignments) {
      // Удаляем только напрямую назначенных тренеров (не из групп)
      if (assignment.memberId && !trainerIdsFromCohorts.includes(assignment.memberId) && !selectedTrainerIdsDirect.includes(assignment.memberId)) {
        // Проверяем, не является ли это студентом
        const isStudent = studentIdsFromCohorts.includes(assignment.memberId) || selectedStudentIdsDirect.includes(assignment.memberId);
        if (!isStudent) {
          await deleteAssignmentMutation.mutateAsync({
            id: assignment.id,
            activityId,
          });
        }
      }
      // Удаляем напрямую назначенных студентов (не из групп)
      if (assignment.memberId && !studentIdsFromCohorts.includes(assignment.memberId) && !selectedStudentIdsDirect.includes(assignment.memberId)) {
        // Проверяем, не является ли это тренером
        const isTrainer = trainerIdsFromCohorts.includes(assignment.memberId) || selectedTrainerIdsDirect.includes(assignment.memberId);
        if (!isTrainer) {
          await deleteAssignmentMutation.mutateAsync({
            id: assignment.id,
            activityId,
          });
        }
      }
      if (assignment.participantGroupId && !selectedCohortIds.includes(assignment.participantGroupId)) {
        await deleteAssignmentMutation.mutateAsync({
          id: assignment.id,
          activityId,
        });
      }
    }
    
    // Добавляем новые назначения
    const promises: Promise<any>[] = [];
    
    // Новые напрямую назначенные тренеры (не из групп)
    for (const trainerId of selectedTrainerIdsDirect.filter(id => !currentDirectTrainerIds.includes(id))) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId: trainerId,
        })
      );
    }
    
    // Новые напрямую назначенные студенты (не из групп)
    for (const studentId of selectedStudentIdsDirect.filter(id => !currentDirectStudentIds.includes(id))) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId: studentId,
        })
      );
    }
    
    // Новые группы
    for (const cohortId of selectedCohortIds.filter(id => !currentCohortIds.includes(id))) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          participantGroupId: cohortId,
        })
      );
    }
    
    await Promise.allSettled(promises);
    
    // Обновляем кеши после обновления назначений
    queryClient.invalidateQueries({ queryKey: ["assignments", activityId] });
    queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
    queryClient.invalidateQueries({ queryKey: ["/api/cohorts"] });
    // Обновляем кеши участников всех затронутых групп
    allCohortIds.forEach((cohortId) => {
      queryClient.invalidateQueries({ queryKey: ["cohorts", cohortId, "members"] });
    });
    
    // Инвалидируем все события этой Activity для обновления списка участников
    await queryClient.invalidateQueries({ queryKey: ["events"] });
    await queryClient.invalidateQueries({ 
      queryKey: ["/api/attendance/events"],
      exact: false 
    });
    await queryClient.refetchQueries({ queryKey: ["events"] });
  };


  // Обработчик сортировки
  const handleSort = (column: "name" | "description" | "location") => {
    if (sortColumn === column) {
      // Если уже сортируем по этой колонке, меняем направление
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else {
        // Сбрасываем сортировку при третьем клике
        setSortColumn(null);
        setSortDirection("asc");
      }
    } else {
      // Начинаем сортировку по новой колонке
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  if (activitiesLoading) {
    return (
      <div className="p-8">
        <div className="text-muted-foreground">Загрузка...</div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">
            {role === "Trainer" ? "Мои тренировки" : "Тренировки"}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            {role === "Trainer" 
              ? "Тренировки, в которых вы являетесь тренером"
              : "Управление тренировками и шаблонами событий"
            }
          </p>
        </div>
        
        <PermissionGate permission="groups.create">
          <Button 
            onClick={handleCreateActivity} 
            data-testid="button-create-activity" 
            className="w-full sm:w-auto"
          >
            <Plus className="w-4 h-4 mr-2" />
            Создать тренировку
          </Button>
        </PermissionGate>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Список тренировок</CardTitle>
              <CardDescription>
                Всего тренировок: {activities.length}
                {!showArchived && archivedCount > 0 && (
                  <span className="text-muted-foreground">
                    {" "}({archivedCount} в архиве)
                  </span>
                )}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="show-archived"
                checked={showArchived}
                onCheckedChange={(checked) => setShowArchived(checked === true)}
              />
              <Label
                htmlFor="show-archived"
                className="text-sm font-normal cursor-pointer"
              >
                Показывать архивные
              </Label>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Поле поиска */}
          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Поиск тренировок по названию, описанию или локации..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
          {isMobile ? (
            <div className="space-y-3">
              {activities.length === 0 ? (
                <div className="text-center text-muted-foreground py-8">
                  Тренировки не найдены
                </div>
              ) : (
                activities.map((activity) => {
                   const materials = activity.materials as { description?: string };
                   const locationName = locations.find(l => l.id === activity.defaultLocationId)?.name;
                   
                   return (
                  <Card 
                    key={activity.id}
                    className="cursor-pointer hover-elevate"
                    onClick={() => navigate(`/activities/${activity.id}`)}
                  >
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <h3 className="font-semibold hover:underline">
                            {activity.name}
                          </h3>
                          {materials?.description && (
                            <p className="text-sm text-muted-foreground mt-1">
                              {materials.description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2 mt-2">
                            {locationName && (
                              <Badge variant="outline">
                                {locationName}
                              </Badge>
                            )}
                            {activity.isArchived && (
                              <Badge variant="secondary">
                                Архивная
                              </Badge>
                            )}
                          </div>
                          {(() => {
                            const dayNames = getScheduleDayNames(activity.scheduleConfig as ScheduleConfig | null);
                            if (dayNames.length === 0) return null;
                            return (
                              <div className="flex flex-wrap gap-[6px] items-start mt-2" style={{ maxWidth: 200 }}>
                                {dayNames.map((day) => (
                                  <Badge key={day} variant="outline" className="text-xs px-2 py-0.5">
                                    {day}
                                  </Badge>
                                ))}
                              </div>
                            );
                          })()}
                          <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                            <ActivityCohortAssignment activity={activity} />
                          </div>
                        </div>
                        <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                          <PermissionGate permission="groups.edit">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditActivity(activity)}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                          </PermissionGate>
                          <PermissionGate permission="groups.delete">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteClick(activity)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </PermissionGate>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )})
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <Button
                      variant={sortColumn === "name" ? "default" : "ghost"}
                      size="sm"
                      className="h-8 px-2 -ml-2"
                      onClick={() => handleSort("name")}
                    >
                      Название
                      {sortColumn === "name" ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="ml-2 h-4 w-4" />
                        ) : (
                          <ArrowDown className="ml-2 h-4 w-4" />
                        )
                      ) : (
                        <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                      )}
                    </Button>
                  </TableHead>
                  <TableHead>
                    <Button
                      variant={sortColumn === "description" ? "default" : "ghost"}
                      size="sm"
                      className="h-8 px-2 -ml-2"
                      onClick={() => handleSort("description")}
                    >
                      Описание
                      {sortColumn === "description" ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="ml-2 h-4 w-4" />
                        ) : (
                          <ArrowDown className="ml-2 h-4 w-4" />
                        )
                      ) : (
                        <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                      )}
                    </Button>
                  </TableHead>
                  <TableHead>
                    <Button
                      variant={sortColumn === "location" ? "default" : "ghost"}
                      size="sm"
                      className="h-8 px-2 -ml-2"
                      onClick={() => handleSort("location")}
                    >
                      Локация
                      {sortColumn === "location" ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="ml-2 h-4 w-4" />
                        ) : (
                          <ArrowDown className="ml-2 h-4 w-4" />
                        )
                      ) : (
                        <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                      )}
                    </Button>
                  </TableHead>
                  <TableHead>Расписание</TableHead>
                  {canViewFinances && <TableHead>Статус</TableHead>}
                  <TableHead className="text-right">Действия</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activities.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canViewFinances ? 6 : 5} className="text-center text-muted-foreground">
                      Тренировки не найдены
                    </TableCell>
                  </TableRow>
                ) : (
                  activities.map((activity) => {
                    const materials = activity.materials as { description?: string };
                    const locationName = locations.find(l => l.id === activity.defaultLocationId)?.name;
                    
                    return (
                    <TableRow 
                      key={activity.id}
                      className="cursor-pointer hover-elevate"
                      onClick={() => navigate(`/activities/${activity.id}`)}
                    >
                      <TableCell>
                        <span className="hover:underline font-medium">
                          {activity.name}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {materials?.description || "-"}
                      </TableCell>
                      <TableCell>
                        {locationName || "-"}
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const dayNames = getScheduleDayNames(activity.scheduleConfig as ScheduleConfig | null);
                          if (dayNames.length === 0) return <span className="text-muted-foreground">-</span>;
                          return (
                            <div className="flex flex-wrap gap-[6px] items-start" style={{ maxWidth: 200 }}>
                              {dayNames.map((day) => (
                                <Badge key={day} variant="outline" className="text-xs px-2 py-0.5">
                                  {day}
                                </Badge>
                              ))}
                            </div>
                          );
                        })()}
                      </TableCell>
                      <PermissionGate permission="finances.viewPayments">
                        <TableCell>
                          {activity.isArchived ? (
                            <Badge variant="secondary">Архивная</Badge>
                          ) : (
                            <Badge variant="default">Активная</Badge>
                          )}
                        </TableCell>
                      </PermissionGate>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                          <PermissionGate permission="groups.edit">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActivityForParticipants(activity);
                                setParticipantsDialogOpen(true);
                              }}
                              title="Управление участниками"
                            >
                              <Users className="w-4 h-4" />
                            </Button>
                          </PermissionGate>
                          <PermissionGate permission="groups.edit">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditActivity(activity)}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                          </PermissionGate>
                          <PermissionGate permission="groups.delete">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteClick(activity)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </PermissionGate>
                        </div>
                      </TableCell>
                    </TableRow>
                  )})
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Диалог создания/редактирования тренировки */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingActivity ? "Редактировать тренировку" : "Создать тренировку"}
            </DialogTitle>
            <DialogDescription>
              {editingActivity
                ? "Внесите изменения в данные тренировки"
                : "Заполните форму для создания новой тренировки"
              }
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
                    render={({ field }) => {
                      const [open, setOpen] = useState(false);
                      
                      return (
                        <FormItem className="flex flex-col">
                          <FormLabel>Локация по умолчанию *</FormLabel>
                          <Popover open={open} onOpenChange={setOpen}>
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
                                        setOpen(false);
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
                                          setOpen(false);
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
                      );
                    }}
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
                    setIsDialogOpen(false);
                    form.reset();
                    setEditingActivity(null);
                    setSelectedTrainerIds([]);
                    setSelectedStudentIds([]);
                    setSelectedCohortIds([]);
                  }}
                >
                  Отмена
                </Button>
                <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                  {editingActivity ? "Сохранить" : "Создать"}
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
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle>
                Удалить тренировку?
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="mt-1">
              Вы уверены, что хотите удалить тренировку "{activityToDelete?.name}"?
              <br />
              Это действие нельзя отменить. Тренировка будет удалена безвозвратно.
              <br />
              <span className="text-muted-foreground text-sm mt-2 block">
                Если тренировка имеет платежи или отмеченную посещаемость, удаление будет невозможно. В таком случае используйте архивацию.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setActivityToDelete(null);
            }}>
              Отмена
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Удаление..." : "Удалить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Диалог управления участниками */}
      <ActivityParticipantsDialog
        open={participantsDialogOpen}
        onOpenChange={(open) => {
          setParticipantsDialogOpen(open);
          if (!open) {
            setActivityForParticipants(null);
          }
        }}
        activity={activityForParticipants}
        onUpdate={() => {
          // Инвалидируем кеши после обновления
          if (activityForParticipants) {
            queryClient.invalidateQueries({ queryKey: ["assignments", activityForParticipants.id] });
            queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
            queryClient.invalidateQueries({ queryKey: ["/api/cohorts"] });
          }
        }}
      />
    </div>
  );
}

