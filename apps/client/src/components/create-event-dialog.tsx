import { useState, useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueries } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format, parse } from "date-fns";
import { ru } from "date-fns/locale";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { insertEventSchema, type Location, type Event } from "@shared/schema";
import type { ActivityItem } from "@/hooks/use-activities";

// Extended Event type that may include additional fields from API responses
type EventWithExtras = Event & {
  trainerInfo?: { name: string; role?: string };
  locationName?: string;
};
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  getActivityTitle,
  getActivityLocation,
  getActivityScheduleSlots,
  getActivityUniqueScheduleSlots,
} from "@/lib/activity-helpers";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClassSessionInput, type ClassSessionValue } from "@/components/complex/class-session-input";
import { X, Check, ChevronsUpDown, Users, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { getParticipants, type ParticipantResponse } from "@/lib/api-participants";
import { useCohortsQuery, useCohortMembersQuery } from "@/hooks/use-cohorts";
import { useAssignmentsQuery, useCreateAssignmentMutation } from "@/hooks/use-assignments";
import { useEventAttendanceQuery } from "@/hooks/use-attendance";
import { useRemoveEventAttendeeMutation } from "@/hooks/use-events";
import { ScheduleBuilder, type ScheduleConfig } from "@/components/schedule-builder";
import { useCreateActivityMutation } from "@/hooks/use-activities";
import { useLocation } from "wouter";

interface CreateEventDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date | null;
  selectedHour?: number;
  event?: EventWithExtras; // Optional event for edit mode
  preSelectedCohortIds?: string[]; // Предзаполненные когорты
}

// Схема формы - только поля, которые есть в БД
// Требования из schema.ts:
// - title: varchar(255).notNull() - обязательное, максимум 255 символов
// - locationId: uuid.notNull() - обязательное
// - startTime: timestamp.notNull() - обязательное
// - endTime: timestamp.notNull() - обязательное
// - status: enum с дефолтом "scheduled" - опциональное в форме
// - activityId: uuid - опциональное
// - eventStaff: jsonb с дефолтом [] - опциональное
// - materials: jsonb с дефолтом {} - опциональное
// - notes: text - опциональное
const eventFormSchema = insertEventSchema.omit({ notes: true }).extend({
  date: z.string().min(1, "Дата обязательна"),
  startTime: z.string().min(1, "Время начала обязательно"),
  endTime: z.string().min(1, "Время окончания обязательно"),
  title: z.string()
    .min(1, "Название обязательно для заполнения")
    .max(255, "Название не должно превышать 255 символов"),
  locationId: z.string()
    .refine((val) => {
      // Проверяем на пустую строку, null, undefined
      if (!val || val.trim() === "") {
        return false;
      }
      // Проверяем, что это валидный UUID
      return z.string().uuid().safeParse(val).success;
    }, {
      message: "Не выбрана локация",
    }),
  color: z.string()
    .refine((val) => {
      // Если пустая строка или не указано - валидно (опциональное поле)
      if (!val || val.trim() === "") {
        return true;
      }
      // Если указано - проверяем формат #RRGGBB
      return /^#[0-9A-Fa-f]{6}$/.test(val);
    }, {
      message: "Цвет должен быть в формате #RRGGBB (например, #6366f1)",
    })
    .optional(),
}).refine(
  (data) => {
    if (data.startTime && data.endTime && data.startTime === data.endTime) {
      return false;
    }
    return true;
  },
  {
    message: "Время начала и окончания не должны совпадать",
    path: ["endTime"], // Показываем ошибку на поле endTime
  }
).refine(
  (data) => {
    if (data.startTime && data.endTime) {
      // Парсим время в минуты для сравнения
      const parseTimeToMinutes = (timeStr: string): number => {
        const [hours, minutes] = timeStr.split(':').map(Number);
        return hours * 60 + minutes;
      };
      
      // Проверяем, что startTime и endTime - строки
      if (typeof data.startTime === "string" && typeof data.endTime === "string") {
        const startMinutes = parseTimeToMinutes(data.startTime);
        const endMinutes = parseTimeToMinutes(data.endTime);
        
        return startMinutes < endMinutes;
      }
    }
    return true;
  },
  {
    message: "Время начала должно быть меньше времени окончания",
    path: ["endTime"], // Показываем ошибку на поле endTime
  }
);

type EventFormData = z.infer<typeof eventFormSchema>;

// Типы для defaultValues формы - используем Partial для совместимости с react-hook-form
type EventFormDefaultValues = Partial<EventFormData>;

// Вспомогательные функции
const getDayName = (dayOfWeek: number): string => {
  const days = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];
  // dayOfWeek: 0=Sunday, 1=Monday, ... -> map to: 6=Sunday, 0=Monday, ...
  return days[(dayOfWeek + 6) % 7] || "";
};

const isStaffRole = (role: string): boolean => {
  return ["Owner", "Admin", "Trainer"].includes(role);
};

const isStudentRole = (role: string): boolean => {
  return role === "Student";
};

const ROLE_LABELS: Record<string, string> = {
  Owner: "Владелец",
  Admin: "Администратор",
  Trainer: "Тренер",
  Student: "Ученик",
  Parent: "Родитель",
};

export function CreateEventDialog({ open, onOpenChange, selectedDate, selectedHour, event, preSelectedCohortIds = [] }: CreateEventDialogProps) {
  const isEditMode = !!event;
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [activeTab, setActiveTab] = useState<"basic" | "schedule" | "participants">("basic");
  const [selectedActivityId, setSelectedActivityId] = useState<string>("");
  const [creationMode, setCreationMode] = useState<"one-off" | "series">("one-off");
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig | null>(null);
  const [importCohortSearchOpen, setImportCohortSearchOpen] = useState(false);
  const [importCohortSearchQuery, setImportCohortSearchQuery] = useState("");
  
  // Участники
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectedCohortId, setSelectedCohortId] = useState<string | null>(null); // Для режима template (одна группа)
  const [selectedCohortIds, setSelectedCohortIds] = useState<string[]>(preSelectedCohortIds); // Для множественного выбора групп
  const [staffSearchOpen, setStaffSearchOpen] = useState(false);
  const [studentSearchOpen, setStudentSearchOpen] = useState(false);
  const [cohortSearchOpen, setCohortSearchOpen] = useState(false);
  const [staffSearchQuery, setStaffSearchQuery] = useState("");
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const [cohortSearchQuery, setCohortSearchQuery] = useState("");
  const [staffError, setStaffError] = useState<string>("");
  const [eventColor, setEventColor] = useState<string>("");

  // Устанавливаем предзаполненные когорты при открытии диалога
  useEffect(() => {
    if (open && preSelectedCohortIds.length > 0 && !isEditMode) {
      setSelectedCohortIds(preSelectedCohortIds);
    }
  }, [open, preSelectedCohortIds, isEditMode]);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });

  const { data: activities = [] } = useQuery<ActivityItem[]>({
    queryKey: ["/api/activities"],
  });

  const { data: allParticipants = [], isLoading: participantsLoading } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: getParticipants,
  });

  const { data: allCohorts = [] } = useCohortsQuery();
  
  // Назначения для выбранной тренировки (используется и при редактировании, если есть activityId)
  const eventActivityId = isEditMode && event?.activityId ? event.activityId : selectedActivityId;
  const { data: activityAssignments = [], isLoading: assignmentsLoading } = useAssignmentsQuery(
    { activityId: eventActivityId || undefined }
  );

  // Загружаем посещаемость для редактирования события
  const { data: attendanceData, isLoading: attendanceLoading } = useEventAttendanceQuery(
    isEditMode && event ? event.id : undefined
  );

  // Мутация для удаления ученика из события
  const removeAttendeeMutation = useRemoveEventAttendeeMutation();
  
  // Мутации для создания Activity и назначений (режим series)
  const createActivityMutation = useCreateActivityMutation();
  const createAssignmentMutation = useCreateAssignmentMutation();

  // Группы, привязанные к выбранной тренировки
  const assignedCohortIds = useMemo(() => {
    return activityAssignments
      .filter((a: any) => a.participantGroupId)
      .map((a: any) => a.participantGroupId);
  }, [activityAssignments]);

  // Группы, привязанные к выбранной тренировки (для режима one-off с шаблоном)
  const availableCohorts = useMemo(() => {
    if (creationMode === "one-off" && selectedActivityId) {
      return allCohorts.filter((c) => 
        assignedCohortIds.includes(c.id) && !c.isArchived
      );
    }
    // В режиме series или без шаблона показываем все доступные группы
    return allCohorts.filter((c) => !c.isArchived);
  }, [allCohorts, assignedCohortIds, creationMode, selectedActivityId]);

  // Участники выбранной группы
  const { data: cohortMembersData = [] } = useCohortMembersQuery(
    selectedCohortId || ""
  );

  // Загружаем участников из множества групп (для редактирования и множественного выбора)
  const cohortMembersQueries = useQueries({
    queries: selectedCohortIds.map((cohortId) => ({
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
      enabled: !!cohortId,
    })),
  });

  // Собираем всех участников из множества групп
  const allCohortMembersFromMultiple = useMemo(() => {
    const members: Array<{ id: string }> = [];
    cohortMembersQueries.forEach((query) => {
      if (query.data && Array.isArray(query.data)) {
        members.push(...query.data);
      }
    });
    return members;
  }, [cohortMembersQueries]);

  // Разделяем участников группы на staff и students (для одной группы)
  const cohortMembers = useMemo(() => {
    const staff: string[] = [];
    const students: string[] = [];
    
    cohortMembersData.forEach((member: any) => {
      // Получаем роль участника из списка всех участников
      const participant = allParticipants.find(p => p.id === member.id);
      if (participant) {
        if (isStaffRole(participant.role)) {
          staff.push(member.id);
        } else if (isStudentRole(participant.role)) {
          students.push(member.id);
        }
      }
    });
    
    return { staff, students };
  }, [cohortMembersData, allParticipants]);

  // Разделяем участников из множества групп на staff и students
  const allCohortMembersByRole = useMemo(() => {
    const staff: string[] = [];
    const students: string[] = [];
    
    allCohortMembersFromMultiple.forEach((member: any) => {
      const participant = allParticipants.find(p => p.id === member.id);
      if (participant) {
        if (isStaffRole(participant.role)) {
          staff.push(member.id);
        } else if (isStudentRole(participant.role)) {
          students.push(member.id);
        }
      }
    });
    
    return { staff, students };
  }, [allCohortMembersFromMultiple, allParticipants]);

  // Фильтруем участников для поиска
  const filteredStaff = useMemo(() => {
    let filtered = allParticipants.filter(p => isStaffRole(p.role));
    
    if (staffSearchQuery) {
      const query = staffSearchQuery.toLowerCase();
      filtered = filtered.filter(p =>
        p.fullName.toLowerCase().includes(query) ||
        (p.email?.toLowerCase() || '').includes(query)
      );
    }
    
    // Исключаем уже выбранных
    return filtered.filter(p => !selectedStaffIds.includes(p.id));
  }, [allParticipants, staffSearchQuery, selectedStaffIds]);

  const filteredStudents = useMemo(() => {
    let filtered = allParticipants.filter(p => isStudentRole(p.role));
    
    if (studentSearchQuery) {
      const query = studentSearchQuery.toLowerCase();
      filtered = filtered.filter(p =>
        p.fullName.toLowerCase().includes(query) ||
        (p.email?.toLowerCase() || '').includes(query)
      );
    }
    
    // Исключаем уже выбранных из selectedStudentIds
    filtered = filtered.filter(p => !selectedStudentIds.includes(p.id));
    
    // В режиме редактирования также исключаем студентов из attendanceData
    if (isEditMode && attendanceData?.records) {
      const attendanceStudentIds = new Set(
        attendanceData.records.map(r => r.studentId).filter((id): id is string => !!id)
      );
      filtered = filtered.filter(p => !attendanceStudentIds.has(p.id));
    }
    
    return filtered;
  }, [allParticipants, studentSearchQuery, selectedStudentIds, isEditMode, attendanceData]);

  const filteredCohorts = useMemo(() => {
    let filtered = availableCohorts;
    
    if (cohortSearchQuery) {
      const query = cohortSearchQuery.toLowerCase();
      filtered = filtered.filter((c) =>
        c.name.toLowerCase().includes(query)
      );
    }
    
    return filtered;
  }, [availableCohorts, cohortSearchQuery]);

  const selectedActivity = activities.find(a => a.id === selectedActivityId);
  // Для режима one-off используем уникальные слоты (без дубликатов), для series - все слоты
  const activityScheduleSlots = selectedActivity 
    ? (creationMode === "one-off" 
        ? getActivityUniqueScheduleSlots(selectedActivity)
        : getActivityScheduleSlots(selectedActivity))
    : [];
  
  // Получаем цвет из activity.materials.color для тренировочных событий
  const activityColor = selectedActivity ? ((selectedActivity.materials as any)?.color || "") : "";

  const defaultFormValues = {
    title: "",
    date: selectedDate ? format(selectedDate, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
    startTime: selectedHour !== undefined ? `${selectedHour.toString().padStart(2, "0")}:00` : "09:00",
    // Для последнего часа (23:00) устанавливаем 23:59 вместо 24:00
    endTime: selectedHour !== undefined 
      ? (selectedHour === 23 ? "23:59" : `${(selectedHour + 1).toString().padStart(2, "0")}:00`)
      : "10:00",
    locationId: "",
    status: "scheduled",
    activityId: undefined,
    color: "",
  } as unknown as EventFormDefaultValues;

  const form = useForm<EventFormData>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: defaultFormValues,
  });

  // Функция для загрузки участников из Activity
  const loadParticipantsFromActivity = async (activityId: string) => {
    try {
      // Загружаем activity_assignments
      const assignmentsResponse = await apiRequest("GET", `/api/assignments?activityId=${activityId}`);
      if (!assignmentsResponse.ok) return;
      const assignmentsData = await assignmentsResponse.json();
      
      // Получаем ID когорт
      const cohortIds = assignmentsData
        .filter((a: any) => a.participantGroupId)
        .map((a: any) => a.participantGroupId);
      
      setSelectedCohortIds(cohortIds);
      if (cohortIds.length === 1) {
        setSelectedCohortId(cohortIds[0]);
      } else {
        setSelectedCohortId(null);
      }
      
      // Загружаем участников из всех когорт
      const allMemberIds: string[] = [];
      for (const cohortId of cohortIds) {
        const membersResponse = await apiRequest("GET", `/api/cohorts/${cohortId}/members`);
        if (membersResponse.ok) {
          const members = await membersResponse.json();
          members.forEach((member: any) => {
            if (!allMemberIds.includes(member.id)) {
              allMemberIds.push(member.id);
            }
          });
        }
      }
      
      // Разделяем на staff и students
      const staffIds: string[] = [];
      const studentIds: string[] = [];
      allMemberIds.forEach((memberId) => {
        const participant = allParticipants.find(p => p.id === memberId);
        if (participant) {
          if (isStaffRole(participant.role)) {
            staffIds.push(memberId);
          } else if (isStudentRole(participant.role)) {
            studentIds.push(memberId);
          }
        }
      });
      
      // Обновляем выбранных участников
      setSelectedStaffIds(prev => [...new Set([...prev, ...staffIds])]);
      setSelectedStudentIds(prev => [...new Set([...prev, ...studentIds])]);
    } catch (error) {
      console.error("Failed to load participants from activity:", error);
    }
  };

  const handleActivityChange = async (activityId: string) => {
    setSelectedActivityId(activityId === "none" ? "" : activityId);
    if (activityId && activityId !== "none") {
      const activity = activities.find(a => a.id === activityId);
      if (activity) {
        // Заполняем форму
        if (!form.getValues("title")) {
          form.setValue("title", getActivityTitle(activity));
        }
        if (activity.defaultLocationId) {
          form.setValue("locationId", activity.defaultLocationId);
        }
        form.setValue("activityId", activityId as unknown as EventFormData["activityId"]);
        
        // Устанавливаем цвет
        const activityColor = (activity.materials as any)?.color;
        if (activityColor && typeof activityColor === "string") {
          form.setValue("color", activityColor);
          setEventColor(activityColor);
        }
        
        // Загружаем участников из привязанных когорт
        await loadParticipantsFromActivity(activityId);
      }
    } else {
      form.setValue("activityId", undefined as unknown as EventFormData["activityId"]);
      // Очищаем участников из групп
      setSelectedCohortIds([]);
      setSelectedCohortId(null);
    }
  };

  const handleCohortChange = (cohortId: string | null) => {
    setSelectedCohortId(cohortId);
    
    if (cohortId) {
      // Добавляем участников группы в выбранные
      setSelectedStaffIds(prev => [...new Set([...prev, ...cohortMembers.staff])]);
      setSelectedStudentIds(prev => [...new Set([...prev, ...cohortMembers.students])]);
    } else {
      // Удаляем участников группы из выбранных
      setSelectedStaffIds(prev => prev.filter(id => !cohortMembers.staff.includes(id)));
      setSelectedStudentIds(prev => prev.filter(id => !cohortMembers.students.includes(id)));
    }
  };

  // Функция для импорта участников из любой группы (Bulk Import)
  const handleImportCohort = async (cohortId: string) => {
    try {
      // Загружаем участников группы через API
      const response = await apiRequest("GET", `/api/cohorts/${cohortId}/members`);
      if (!response.ok) throw new Error("Failed to fetch cohort members");
      const members = await response.json();
      
      // Получаем ID студентов и сотрудников из группы
      const newStudentIds: string[] = [];
      const newStaffIds: string[] = [];
      
      members.forEach((member: any) => {
        const participant = allParticipants.find(p => p.id === member.id);
        if (participant) {
          if (isStudentRole(participant.role)) {
            newStudentIds.push(member.id);
          } else if (isStaffRole(participant.role)) {
            newStaffIds.push(member.id);
          }
        }
      });
      
      // Мержим с текущими (без дублей)
      setSelectedStudentIds(prev => [...new Set([...prev, ...newStudentIds])]);
      setSelectedStaffIds(prev => [...new Set([...prev, ...newStaffIds])]);
      
      const cohort = allCohorts.find((c) => c.id === cohortId);
      toast({ 
        title: "Участники добавлены", 
        description: `Добавлено ${newStudentIds.length + newStaffIds.length} человек из группы "${cohort?.name || 'неизвестная'}"` 
      });
      
      setImportCohortSearchOpen(false);
      setImportCohortSearchQuery("");
    } catch (error) {
      toast({
        title: "Ошибка",
        description: "Не удалось загрузить участников группы",
        variant: "destructive",
      });
    }
  };

  const handleAddStaff = (memberId: string) => {
    if (!selectedStaffIds.includes(memberId)) {
      setSelectedStaffIds([...selectedStaffIds, memberId]);
      // Очищаем ошибку при добавлении сотрудника
      setStaffError("");
    }
    setStaffSearchOpen(false);
    setStaffSearchQuery("");
  };

  const handleRemoveStaff = (memberId: string) => {
    // Все участники редактируемы, независимо от источника (группа, activity, вручную)
    setSelectedStaffIds(selectedStaffIds.filter(id => id !== memberId));
  };

  const handleAddStudent = (memberId: string) => {
    // Проверяем, что студент еще не добавлен
    if (!selectedStudentIds.includes(memberId)) {
      // Помечаем студента как добавленного вручную
      manuallyAddedStudentsRef.current.add(memberId);
      
      // Если студент был явно удален, убираем его из списка явно удаленных
      // Это позволяет пользователю добавить студента обратно после удаления
      if (explicitlyRemovedStudentsRef.current.has(memberId)) {
        explicitlyRemovedStudentsRef.current.delete(memberId);
      }
      
      setSelectedStudentIds(prev => [...prev, memberId]);
    }
    setStudentSearchOpen(false);
    setStudentSearchQuery("");
  };

  const handleRemoveStudent = async (memberId: string) => {
    // Все участники редактируемы, независимо от источника (группа, activity, вручную)
    // В режиме редактирования: удаляем через API
    if (isEditMode && event) {
      try {
        // Убираем студента из списка вручную добавленных (если он там был)
        manuallyAddedStudentsRef.current.delete(memberId);
        
        // Помечаем студента как явно удаленного, если он был в начальном attendance или в текущем selectedStudentIds
        // Это гарантирует, что при сохранении он не будет восстановлен
        if (initialAttendanceStudentIdsRef.current.has(memberId) || selectedStudentIds.includes(memberId)) {
          explicitlyRemovedStudentsRef.current.add(memberId);
        }
        
        // Обновляем локальное состояние сразу для лучшего UX
        setSelectedStudentIds(prev => prev.filter(id => id !== memberId));
        
        await removeAttendeeMutation.mutateAsync({
          eventId: event.id,
          studentId: memberId,
        });
        
        // Состояние уже обновлено выше, но после успешного удаления
        // attendanceData обновится через инвалидацию кеша, и useEffect синхронизирует состояние
        // Принудительно обновляем attendance для немедленного отображения
        await queryClient.refetchQueries({ 
          queryKey: [`/api/attendance/events/${event.id}/attendance`] 
        });
        
        console.log('[CreateEventDialog] handleRemoveStudent - success');
        
        toast({
          title: "Ученик удален",
          description: "Ученик больше не записан на это событие",
        });
      } catch (error) {
        console.error('[CreateEventDialog] handleRemoveStudent - error', error);
        
        // В случае ошибки возвращаем студента обратно в список
        setSelectedStudentIds(prev => {
          if (!prev.includes(memberId)) {
            return [...prev, memberId];
          }
          return prev;
        });
        
        // Убираем из списка явно удаленных, если была ошибка
        explicitlyRemovedStudentsRef.current.delete(memberId);
        
        // Показываем ошибку
        const errorMessage = error instanceof Error 
          ? error.message 
          : "Не удалось удалить ученика";
        
        toast({
          title: "Ошибка удаления",
          description: errorMessage.includes("платеж") 
            ? "Запись связана с платежом. Для прошедших событий с оплатой удаление запрещено."
            : errorMessage,
          variant: "destructive",
        });
      }
    } else {
      // В режиме создания: просто удаляем из локального состояния
      manuallyAddedStudentsRef.current.delete(memberId);
      setSelectedStudentIds(prev => prev.filter(id => id !== memberId));
    }
  };

  // Состояние для сегментированного ввода даты и времени
  // Инициализируем пустыми значениями, реальные значения устанавливаются в useEffect при открытии
  const [sessionValue, setSessionValue] = useState<ClassSessionValue>({
    date: "",
    startTime: "",
    endTime: "",
  });

  // Отслеживаем, для какого события мы уже загрузили attendance
  const loadedAttendanceForEventIdRef = useRef<string | null>(null);
  // Отслеживаем студентов, которые были добавлены вручную в этом сеансе диалога
  const manuallyAddedStudentsRef = useRef<Set<string>>(new Set());
  // Сохраняем начальное состояние attendance при открытии диалога (для сохранения всех студентов при редактировании)
  const initialAttendanceStudentIdsRef = useRef<Set<string>>(new Set());
  // Отслеживаем студентов, которые были явно удалены пользователем в этом сеансе
  const explicitlyRemovedStudentsRef = useRef<Set<string>>(new Set());

  // Синхронизация sessionValue с формой (только при реальных изменениях)
  const prevSessionValueRef = useRef<ClassSessionValue>(sessionValue);
  
  useEffect(() => {
    const prev = prevSessionValueRef.current;
    const hasChanged = 
      prev.date !== sessionValue.date ||
      prev.startTime !== sessionValue.startTime ||
      prev.endTime !== sessionValue.endTime;

    if (hasChanged) {
      if (sessionValue.date) {
        form.setValue("date", sessionValue.date, { shouldValidate: false });
      }
      if (sessionValue.startTime) {
        form.setValue("startTime", sessionValue.startTime, { shouldValidate: false });
      }
      if (sessionValue.endTime) {
        form.setValue("endTime", sessionValue.endTime, { shouldValidate: false });
      }
      prevSessionValueRef.current = sessionValue;
    }
  }, [sessionValue, form]);

  // Сбрасываем prevSessionValueRef при закрытии диалога для корректного обновления при следующем открытии
  useEffect(() => {
    if (!open) {
      // При закрытии диалога сбрасываем ref, чтобы при следующем открытии
      // значения гарантированно обновились даже если selectedDate/selectedHour не изменились
      prevSessionValueRef.current = { date: "", startTime: "", endTime: "" };
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      setActiveTab("basic");
      // Сбрасываем режим создания только для нового события
      if (!isEditMode) {
        setCreationMode("one-off");
        setScheduleConfig(null);
      }
      // Сбрасываем ref при открытии диалога
      loadedFromActivityRef.current = { activityId: null, eventStaffIds: '', activityAssignmentsIds: '' };
      lastProcessedRef.current = { cohortIds: '', staffIds: '', studentIds: '' };
      setStaffSearchQuery("");
      setStudentSearchQuery("");
      setCohortSearchQuery("");
      setStaffError("");
      
      // Сбрасываем ref при открытии диалога, чтобы загрузить актуальные данные
      loadedAttendanceForEventIdRef.current = null;
      // Сбрасываем список вручную добавленных студентов
      manuallyAddedStudentsRef.current.clear();
      // Сбрасываем начальное состояние attendance
      initialAttendanceStudentIdsRef.current.clear();
      // Сбрасываем список явно удаленных студентов
      explicitlyRemovedStudentsRef.current.clear();
      
      if (isEditMode && event) {
        // Edit mode: pre-populate with event data
        const startTimeStr = typeof event.startTime === 'string' ? event.startTime : event.startTime.toISOString();
        const endTimeStr = event.endTime ? (typeof event.endTime === 'string' ? event.endTime : event.endTime.toISOString()) : null;
        const startDate = new Date(startTimeStr);
        const endDate = endTimeStr ? new Date(endTimeStr) : null;
        
        const initialDate = format(startDate, "yyyy-MM-dd");
        const initialStartTime = format(startDate, "HH:mm");
        const initialEndTime = endDate ? format(endDate, "HH:mm") : format(new Date(startDate.getTime() + 60 * 60 * 1000), "HH:mm");
        
        setSessionValue({
          date: initialDate,
          startTime: initialStartTime,
          endTime: initialEndTime,
        });
        
        // Для редактирования используем существующий activityId
        setSelectedActivityId(event.activityId || "");
        
        // Pre-populate event staff if exists
        const staffIds: string[] = [];
        if (event.eventStaff && Array.isArray(event.eventStaff) && event.eventStaff.length > 0) {
          // Загружаем сотрудников из eventStaff
          event.eventStaff.forEach((staff: any) => {
            if (staff.memberId) {
              staffIds.push(staff.memberId);
            }
          });
        } else if (event?.activityId) {
          // Если eventStaff пустой, но есть activityId, загружаем из activity_assignments
          // Это будет обработано в useEffect ниже, когда загрузятся activityAssignments
        }
        setSelectedStaffIds(staffIds);
        // Students will be loaded from attendance in useEffect below
        setSelectedStudentIds([]);
        
        // Загружаем группы из activity_assignments для этой тренировки
        // Это будет обработано в useEffect ниже, когда загрузятся activityAssignments
        setSelectedCohortId(null);
        setSelectedCohortIds([]);
        
        // Получаем цвет из event.materials.color или из activity.materials.color
        let eventColorValue = "";
        if (event.materials && (event.materials as any).color) {
          eventColorValue = (event.materials as any).color;
        } else if (event.activityId) {
          const activity = activities.find(a => a.id === event.activityId);
          if (activity) {
            eventColorValue = (activity.materials as any)?.color || "";
          }
        }
        setEventColor(eventColorValue);
        
        const resetValues = {
          title: event.title || "",
          date: initialDate,
          startTime: initialStartTime,
          endTime: initialEndTime,
          locationId: event.locationId || "",
          status: (event.status === "scheduled" || event.status === "completed" || event.status === "canceled") 
            ? event.status 
            : "scheduled",
          activityId: event.activityId || undefined,
          color: eventColorValue,
        } as unknown as Parameters<typeof form.reset>[0];
        form.reset(resetValues);
      } else {
        // Create mode: use defaults
        setSelectedActivityId("");
        setSelectedStaffIds([]);
        setSelectedStudentIds([]);
        setSelectedCohortId(null);
        
        // ВАЖНО: Всегда используем актуальные значения selectedDate и selectedHour при каждом открытии
        const initialDate = selectedDate ? format(selectedDate, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
        const initialStartTime = selectedHour !== undefined ? `${selectedHour.toString().padStart(2, "0")}:00` : "09:00";
        // Для последнего часа (23:00) устанавливаем 23:59 вместо 24:00
        const initialEndTime = selectedHour !== undefined 
          ? (selectedHour === 23 ? "23:59" : `${(selectedHour + 1).toString().padStart(2, "0")}:00`)
          : "10:00";
        
        // Сначала сбрасываем форму с новыми значениями
        const resetValues = {
          title: "",
          date: initialDate,
          startTime: initialStartTime,
          endTime: initialEndTime,
          locationId: "",
          status: "scheduled",
          activityId: undefined,
          color: "",
        } as unknown as Parameters<typeof form.reset>[0];
        form.reset(resetValues);
        setEventColor("");
        
        // Затем обновляем sessionValue с небольшой задержкой для гарантированного обновления
        // Это необходимо для корректной работы с ClassSessionInput
        setTimeout(() => {
          setSessionValue({
            date: initialDate,
            startTime: initialStartTime,
            endTime: initialEndTime,
          });
        }, 0);
      }
    }
  }, [open, selectedDate, selectedHour, form, isEditMode, event, activities]);

  // Обновляем выбранных участников при изменении группы (для режима template - одна группа)
  useEffect(() => {
    if (selectedCohortId && cohortMembersData.length > 0) {
      setSelectedStaffIds(prev => [...new Set([...prev, ...cohortMembers.staff])]);
      setSelectedStudentIds(prev => [...new Set([...prev, ...cohortMembers.students])]);
      // Также добавляем в множественный список
      if (!selectedCohortIds.includes(selectedCohortId)) {
        setSelectedCohortIds(prev => [...prev, selectedCohortId]);
      }
    }
  }, [selectedCohortId, cohortMembers.staff, cohortMembers.students, cohortMembersData, selectedCohortIds]);

  // Ref для отслеживания уже загруженных данных из activity, чтобы избежать повторной загрузки
  const loadedFromActivityRef = useRef<{
    activityId: string | null;
    eventStaffIds: string;
    activityAssignmentsIds: string;
  }>({ activityId: null, eventStaffIds: '', activityAssignmentsIds: '' });

  // Загружаем группы и сотрудников из activity при редактировании события
  useEffect(() => {
    if (isEditMode && event?.activityId && activityAssignments.length > 0) {
      // Проверяем, изменились ли данные, чтобы избежать повторной обработки
      const eventStaffIds = event.eventStaff && Array.isArray(event.eventStaff)
        ? event.eventStaff.map((s: any) => s.memberId).filter(Boolean).sort().join(',')
        : '';
      const activityAssignmentsIds = activityAssignments
        .map((a: any) => `${a.memberId || ''}_${a.participantGroupId || ''}`)
        .sort()
        .join(',');

      const hasChanged = 
        loadedFromActivityRef.current.activityId !== event.activityId ||
        loadedFromActivityRef.current.eventStaffIds !== eventStaffIds ||
        loadedFromActivityRef.current.activityAssignmentsIds !== activityAssignmentsIds;

      if (!hasChanged) {
        return; // Данные уже загружены, пропускаем
      }

      // 1. Загружаем группы из activity_assignments
      const cohortIdsFromActivity = activityAssignments
        .filter((a: any) => a.participantGroupId)
        .map((a: any) => a.participantGroupId)
        .filter((id: any): id is string => !!id);
      
      if (cohortIdsFromActivity.length > 0) {
        setSelectedCohortIds(cohortIdsFromActivity);
        // Если только одна группа, устанавливаем selectedCohortId для совместимости
        if (cohortIdsFromActivity.length === 1) {
          setSelectedCohortId(cohortIdsFromActivity[0]);
        }
      }

      // 2. Всегда загружаем сотрудников из activity_assignments (не только если eventStaff пустой)
      // Получаем сотрудников напрямую привязанных к тренировке
      const directStaffIds = activityAssignments
        .filter((a: any) => a.memberId)
        .map((a: any) => a.memberId)
        .filter((id: any): id is string => !!id);

      // Получаем ID сотрудников из eventStaff (если есть)
      const eventStaffMemberIds = event.eventStaff && Array.isArray(event.eventStaff)
        ? event.eventStaff.map((s: any) => s.memberId).filter(Boolean)
        : [];

      // Объединяем: сначала из eventStaff, потом из activityAssignments (без дублей)
      const allStaffIdsToAdd = [...new Set([...eventStaffMemberIds, ...directStaffIds])];

      if (allStaffIdsToAdd.length > 0) {
        setSelectedStaffIds(prev => {
          // Добавляем только тех, кого еще нет
          const newIds = allStaffIdsToAdd.filter(id => !prev.includes(id));
          if (newIds.length === 0) return prev;
          return [...new Set([...prev, ...newIds])];
        });
      }

      // 3. Загружаем учеников напрямую привязанных к тренировке (если они есть в activityAssignments)
      // Но только если их еще нет в selectedStudentIds (они могут быть уже загружены из attendance)
      // Важно: проверяем роли только если allParticipants загружен
      if (allParticipants.length > 0) {
        const directStudentIds = activityAssignments
          .filter((a: any) => a.memberId)
          .map((a: any) => a.memberId)
          .filter((id: any): id is string => !!id);

        // Проверяем роли участников, чтобы определить, кто из них студент
        if (directStudentIds.length > 0) {
          setSelectedStudentIds(prev => {
            // Фильтруем только тех, кто является студентом и еще не добавлен
            const studentIdsToAdd = directStudentIds.filter((id: string) => {
              const participant = allParticipants.find(p => p.id === id);
              return participant && isStudentRole(participant.role) && !prev.includes(id);
            });
            if (studentIdsToAdd.length === 0) return prev;
            return [...new Set([...prev, ...studentIdsToAdd])];
          });
        }
      }

      // Обновляем ref после обработки
      loadedFromActivityRef.current = {
        activityId: event.activityId,
        eventStaffIds,
        activityAssignmentsIds,
      };
    }
  }, [isEditMode, event?.activityId, event?.eventStaff, activityAssignments, allParticipants]);

  // Загружаем участников из множества групп при изменении selectedCohortIds
  // Используем ref для отслеживания уже обработанных значений, чтобы избежать бесконечных циклов
  const lastProcessedRef = useRef<{
    cohortIds: string;
    staffIds: string;
    studentIds: string;
  }>({ cohortIds: '', staffIds: '', studentIds: '' });
  
  useEffect(() => {
    const cohortIdsKey = selectedCohortIds.sort().join(',');
    const staffIdsKey = allCohortMembersByRole.staff.sort().join(',');
    const studentIdsKey = allCohortMembersByRole.students.sort().join(',');
    
    // Проверяем, изменились ли значения
    const hasChanged = 
      lastProcessedRef.current.cohortIds !== cohortIdsKey ||
      lastProcessedRef.current.staffIds !== staffIdsKey ||
      lastProcessedRef.current.studentIds !== studentIdsKey;
    
    if (hasChanged && selectedCohortIds.length > 0 && (allCohortMembersByRole.staff.length > 0 || allCohortMembersByRole.students.length > 0)) {
      // Обновляем только если есть новые участники, которых еще нет в списках
      setSelectedStaffIds(prev => {
        const newStaff = allCohortMembersByRole.staff.filter(id => !prev.includes(id));
        if (newStaff.length === 0) return prev;
        return [...new Set([...prev, ...allCohortMembersByRole.staff])];
      });
      
      setSelectedStudentIds(prev => {
        const newStudents = allCohortMembersByRole.students.filter(id => !prev.includes(id));
        if (newStudents.length === 0) return prev;
        return [...new Set([...prev, ...allCohortMembersByRole.students])];
      });
      
      // Обновляем ref после обработки
      lastProcessedRef.current = {
        cohortIds: cohortIdsKey,
        staffIds: staffIdsKey,
        studentIds: studentIdsKey,
      };
    }
  }, [selectedCohortIds, allCohortMembersByRole]);

  // Загружаем учеников из attendance при редактировании события
  useEffect(() => {
    if (isEditMode && event) {
      // Получаем все studentId из attendance records (если есть)
      const studentIds = attendanceData?.records
        ?.map(record => record.studentId)
        .filter((id): id is string => !!id) || [];
      
      // Загружаем только если это новое событие или диалог только что открылся
      if (loadedAttendanceForEventIdRef.current !== event.id) {
        // Сохраняем начальное состояние attendance для использования при сохранении
        // ВАЖНО: сохраняем даже если массив пустой, чтобы знать, что событие было загружено
        initialAttendanceStudentIdsRef.current = new Set(studentIds);
        
        // Устанавливаем selectedStudentIds из всех записей attendance
        // Это гарантирует, что при открытии диалога все существующие студенты отображаются
        setSelectedStudentIds(studentIds);
        loadedAttendanceForEventIdRef.current = event.id;
        // Сбрасываем список вручную добавленных студентов при загрузке нового события
        manuallyAddedStudentsRef.current.clear();
        // Сбрасываем список явно удаленных студентов
        explicitlyRemovedStudentsRef.current.clear();
      } else {
        // Если событие то же, но данные обновились (например, после удаления через API),
        // отслеживаем студентов, которые исчезли из attendanceData
        const currentFromAttendance = new Set(studentIds);
        const prevSelected = new Set(selectedStudentIds);
        
        // Находим студентов, которые были в selectedStudentIds, но исчезли из attendanceData
        const disappeared = Array.from(prevSelected).filter(id => !currentFromAttendance.has(id));
        
        // Помечаем их как явно удаленных, если они были в начальном состоянии
        disappeared.forEach(id => {
          if (initialAttendanceStudentIdsRef.current.has(id)) {
            explicitlyRemovedStudentsRef.current.add(id);
          }
        });
        
        // НЕ обновляем selectedStudentIds автоматически - пользователь видит актуальное состояние
        // через selectedStudents (который объединяет attendanceData и selectedStudentIds)
        // При сохранении мы используем initialAttendanceStudentIdsRef + selectedStudentIds - explicitlyRemoved
      }
    } else if (isEditMode && event && (!attendanceData || !attendanceData.records || attendanceData.records.length === 0)) {
      // Если attendance пустой и событие уже загружено, это значит все студенты были удалены
      // Но мы не очищаем selectedStudentIds, так как пользователь мог добавить новых вручную
      if (loadedAttendanceForEventIdRef.current !== event.id) {
        // Если событие еще не загружено, но attendance пустой - сохраняем пустое начальное состояние
        initialAttendanceStudentIdsRef.current.clear();
        setSelectedStudentIds([]);
        loadedAttendanceForEventIdRef.current = event.id;
        manuallyAddedStudentsRef.current.clear();
        explicitlyRemovedStudentsRef.current.clear();
      }
    }
  }, [isEditMode, event, attendanceData]);

  // Автоматическое переключение на вкладку с ошибкой валидации
  // Переключаемся только после попытки отправки формы (isSubmitted)
  useEffect(() => {
    const { errors, isSubmitted } = form.formState;
    
    // Переключаемся только если форма была отправлена и есть ошибки
    if (!isSubmitted || Object.keys(errors).length === 0) {
      return;
    }
    
    // Приоритет: сначала проверяем вкладку "Основное" (basic)
    // Поля: title, locationId, activityId, color
    if (errors.title || errors.locationId || errors.activityId || errors.color) {
      setActiveTab("basic");
      return;
    }
    
    // Затем проверяем вкладку "Расписание" (schedule)
    // Поля: date, startTime, endTime
    if (errors.date || errors.startTime || errors.endTime) {
      setActiveTab("schedule");
      return;
    }
  }, [form.formState.errors, form.formState.isSubmitted]);

  const createEventMutation = useMutation({
    mutationFn: async (data: any) => {
      if (isEditMode && event) {
        return await apiRequest("PATCH", `/api/events/${event.id}`, data);
      }
      return await apiRequest("POST", "/api/events", data);
    },
    onSuccess: async (data: any) => {
      // Инвалидируем все запросы событий (список и отдельные события)
      // Используем queryKey напрямую для более надежной инвалидации
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      
      // При редактировании инвалидируем конкретное событие и его attendance
      if (isEditMode && event) {
        await queryClient.invalidateQueries({ queryKey: ["events", event.id] });
        await queryClient.invalidateQueries({ 
          queryKey: [`/api/attendance/events/${event.id}/attendance`] 
        });
        // Принудительно обновляем attendance для немедленного отображения
        await queryClient.refetchQueries({ 
          queryKey: [`/api/attendance/events/${event.id}/attendance`] 
        });
      }
      
      // Если событие связано с Activity, инвалидируем все события этой Activity
      if (data?.activityId || event?.activityId) {
        const activityId = data?.activityId || event?.activityId;
        // Инвалидируем все события, которые могут быть связаны с этой Activity
        // Это обновит список участников во всех карточках событий
        await queryClient.invalidateQueries({ queryKey: ["events"] });
        // Также инвалидируем все attendance запросы для событий этой Activity
        // Используем префикс для инвалидации всех attendance
        await queryClient.invalidateQueries({ 
          queryKey: ["/api/attendance/events"],
          exact: false 
        });
      }
      
      // Принудительно обновляем данные для немедленного отображения
      await queryClient.refetchQueries({ queryKey: ["events"] });
      // Очищаем список вручную добавленных студентов после успешного сохранения
      manuallyAddedStudentsRef.current.clear();
      
      toast({
        title: isEditMode ? "Событие обновлено" : "Событие создано",
        description: isEditMode 
          ? "Событие успешно обновлено" 
          : "Новое событие успешно добавлено в календарь",
      });
      form.reset();
      onOpenChange(false);
    },
    onError: () => {
      toast({
        title: "Ошибка",
        description: isEditMode ? "Не удалось обновить событие" : "Не удалось создать событие",
        variant: "destructive",
      });
    },
  });

  // Функция для создания назначений Activity
  const createAssignmentsForActivity = async (activityId: string) => {
    const promises: Promise<any>[] = [];
    
    // Добавляем тренеров
    for (const trainerId of selectedStaffIds) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId: trainerId,
        })
      );
    }
    
    // Добавляем студентов, напрямую привязанных к тренировке
    for (const studentId of selectedStudentIds) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId: studentId,
        })
      );
    }
    
    // Добавляем когорты
    for (const cohortId of selectedCohortIds) {
      promises.push(
        createAssignmentMutation.mutateAsync({
          activityId,
          participantGroupId: cohortId,
        })
      );
    }
    
    await Promise.allSettled(promises);
    
    // Обновляем кеши
    queryClient.invalidateQueries({ queryKey: ["assignments", activityId] });
    queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
    queryClient.invalidateQueries({ queryKey: ["/api/cohorts"] });
  };

  const handleSubmit = async (data: EventFormData) => {
    // В режиме редактирования блокируем сохранение, если критичные данные еще загружаются
    // Это предотвращает race conditions и гарантирует, что у нас есть актуальные данные
    const isDataLoading = isEditMode && event && (
      attendanceLoading || 
      participantsLoading || 
      (event?.activityId && assignmentsLoading)
    );
    
    if (isDataLoading) {
      toast({
        title: "Загрузка данных",
        description: "Пожалуйста, подождите, пока загрузятся все данные",
        variant: "default",
      });
      return;
    }
    
    // Валидация: сотрудники обязательны
    if (selectedStaffIds.length === 0) {
      setStaffError("Необходимо выбрать хотя бы одного сотрудника");
      setActiveTab("participants");
      toast({
        title: "Ошибка валидации",
        description: "Необходимо выбрать хотя бы одного сотрудника",
        variant: "destructive",
      });
      return;
    }
    
    // Очищаем ошибку при успешной валидации
    setStaffError("");

    // Дополнительная проверка locationId для защиты от edge cases
    if (!data.locationId || (typeof data.locationId === "string" && data.locationId.trim() === "")) {
      toast({
        title: "Ошибка валидации",
        description: "Не выбрана локация",
        variant: "destructive",
      });
      return;
    }

    if (creationMode === "one-off") {
      // Режим "Разовое занятие": создаем Event
      const eventData: any = {
        title: data.title,
        locationId: data.locationId,
        startTime: new Date(`${data.date}T${data.startTime}`).toISOString(),
        endTime: new Date(`${data.date}T${data.endTime}`).toISOString(),
        status: data.status || "scheduled",
      };
      
      if (data.color) {
        eventData.materials = { color: data.color };
      }
      
      if (selectedActivityId) {
        eventData.activityId = selectedActivityId;
      }
      
      if (selectedStaffIds.length > 0) {
        eventData.eventStaff = selectedStaffIds.map((memberId) => {
          const participant = allParticipants.find(p => p.id === memberId);
          return {
            memberId,
            role: (participant?.role === "Owner" ? "head_coach" : 
                  participant?.role === "Admin" ? "head_coach" : 
                  participant?.role === "Trainer" ? "head_coach" : "assistant") as "head_coach" | "assistant" | "substitute",
            isAutoAssigned: false,
          };
        });
      }
      
      // В режиме редактирования: объединяем студентов из attendanceData и selectedStudentIds
      // В режиме создания: используем только selectedStudentIds
      if (isEditMode && event) {
        // ВАЖНО: ВСЕГДА используем attendanceData как источник истины (single source of truth)
        // Это гарантирует, что все студенты из attendanceData будут сохранены,
        // даже если initialAttendanceStudentIdsRef был пустым при открытии диалога
        const baseStudentIds = attendanceData?.records
          ?.map(r => r.studentId)
          .filter((id): id is string => !!id) || [];
        
        const currentStudentIds = selectedStudentIds;
        const explicitlyRemoved = Array.from(explicitlyRemovedStudentsRef.current);
        
        // Объединяем: базовое состояние (из attendanceData) + вручную добавленные - явно удаленные
        // Это гарантирует сохранение всех студентов из attendanceData + вручную добавленных
        const allStudentIds = [...new Set([...baseStudentIds, ...currentStudentIds])]
          .filter(id => !explicitlyRemoved.includes(id));
        
        // Отправляем все студенты, даже если массив пустой (чтобы очистить attendance, если все удалены)
        eventData.studentIds = allStudentIds;
      } else if (selectedStudentIds.length > 0) {
        // В режиме создания: используем только selectedStudentIds
        eventData.studentIds = selectedStudentIds;
      }
      
      // Удаляем undefined поля
      Object.keys(eventData).forEach(key => {
        if (eventData[key] === undefined) {
          delete eventData[key];
        }
      });
      
      createEventMutation.mutate(eventData);
    } else {
      // Режим "Серия занятий": создаем Activity
      // Проверяем наличие расписания: либо rrule (старый формат), либо daySlots (новый формат)
      if (!scheduleConfig?.rrule && !scheduleConfig?.daySlots?.length) {
        toast({
          title: "Ошибка валидации",
          description: "Необходимо настроить расписание для серии занятий",
          variant: "destructive",
        });
        setActiveTab("schedule");
        return;
      }
      
      const activityData: any = {
        name: data.title,
        defaultLocationId: data.locationId || null,
        scheduleConfig: scheduleConfig,
      };
      
      // Добавляем materials только если есть цвет (не пустая строка)
      if (data.color && (data.color as string).trim() !== "") {
        activityData.materials = {
          description: "",
          color: data.color,
        };
      }
      
      createActivityMutation.mutate(activityData, {
        onSuccess: async (newActivity) => {
          if (newActivity?.id) {
            // Создаем назначения (тренеры и когорты)
            await createAssignmentsForActivity(newActivity.id);
            
            toast({
              title: "Серия занятий создана",
              description: "События будут сгенерированы автоматически",
            });
            
            // Инвалидируем кеш событий для обновления календаря
            await queryClient.invalidateQueries({ queryKey: ["events"] });
            await queryClient.refetchQueries({ queryKey: ["events"] });
          }
          form.reset();
          onOpenChange(false);
        },
        onError: (error: any) => {
          toast({
            title: "Ошибка создания",
            description: error.message || "Не удалось создать серию занятий",
            variant: "destructive",
          });
        }
      });
    }
  };

  const selectedStaff = allParticipants.filter(p => selectedStaffIds.includes(p.id));
  
  // Формируем список выбранных студентов, включая тех, кто есть в attendance, но не в allParticipants
  const selectedStudents = useMemo(() => {
    // Объединяем студентов из selectedStudentIds и attendanceData
    const allSelectedIds = new Set<string>(selectedStudentIds);
    
    // В режиме редактирования добавляем студентов из attendanceData
    if (isEditMode && attendanceData?.records) {
      attendanceData.records.forEach(record => {
        if (record.studentId) {
          allSelectedIds.add(record.studentId);
        }
      });
    }
    
    // Создаем Map для быстрого поиска участников по ID
    const participantsMap = new Map(allParticipants.map(p => [p.id, p]));
    const result: ParticipantResponse[] = [];
    const processedIds = new Set<string>();
    
    // Обрабатываем все выбранные ID
    for (const studentId of allSelectedIds) {
      if (processedIds.has(studentId)) continue;
      processedIds.add(studentId);
      
      // Если студент есть в allParticipants, используем его данные
      const participant = participantsMap.get(studentId);
      if (participant) {
        result.push(participant);
      } else if (isEditMode && attendanceData?.records) {
        // Если студента нет в allParticipants, но есть в attendanceData, создаем объект из attendance
        const record = attendanceData.records.find(r => r.studentId === studentId);
        if (record) {
          result.push({
            id: record.studentId,
            fullName: record.student.fullName,
            login: null,
            email: record.student.email,
            phone: record.student.phone,
            avatarUrl: record.student.avatarUrl,
            role: "Student",
            roleId: "", // Не используется для отображения
            isActive: false, // Может быть неактивным
            createdAt: "",
            userId: record.studentId, // В attendance student.id - это memberId, используем studentId
            bio: null,
            telegram: null,
            whatsapp: null,
            theme: null,
            position: null,
            notes: null,
          } as ParticipantResponse);
        }
      }
    }
    
    return result;
  }, [allParticipants, selectedStudentIds, attendanceData, isEditMode]);
  
  const selectedCohort = availableCohorts.find((c) => c.id === selectedCohortId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" data-testid={isEditMode ? "dialog-edit-event" : "dialog-create-event"}>
        <DialogHeader>
          <DialogTitle>{isEditMode ? "Редактировать событие" : "Создать событие"}</DialogTitle>
          <DialogDescription>
            {isEditMode ? "Измените информацию о событии" : "Добавьте новое событие в календарь"}
          </DialogDescription>
        </DialogHeader>

        {/* Переключатель режимов создания */}
        {!isEditMode && (
          <div className="mb-4">
            <Tabs value={creationMode} onValueChange={(v) => setCreationMode(v as "one-off" | "series")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="one-off">Разовое занятие</TabsTrigger>
                <TabsTrigger value="series">Серия занятий</TabsTrigger>
              </TabsList>
            </Tabs>
            
          </div>
        )}

        {/* Ссылка на редактирование серии для событий с activityId */}
        {isEditMode && event?.activityId && (
          <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-md">
            <p className="text-sm text-blue-900 dark:text-blue-100 mb-2">
              Это событие является частью серии занятий.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                navigate(`/activities/${event.activityId}`);
              }}
            >
              Редактировать серию
            </Button>
          </div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "basic" | "schedule" | "participants")}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="basic">Основное</TabsTrigger>
                <TabsTrigger value="schedule">Расписание</TabsTrigger>
                <TabsTrigger value="participants">Участники</TabsTrigger>
              </TabsList>

              {/* Вкладка 1: Основное */}
              <TabsContent value="basic" className="space-y-4 px-1">
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Название <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          value={typeof field.value === "string" ? field.value : ""}
                          placeholder="Волейбол, баскетбол" 
                          data-testid="input-event-title" 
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
                    <FormItem>
                      <FormLabel>Локация <span className="text-destructive">*</span></FormLabel>
                      <Select 
                        value={typeof field.value === "string" ? field.value : ""} 
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-event-location">
                            <SelectValue placeholder="Выберите локацию" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {locations.map((location) => (
                            <SelectItem key={location.id} value={location.id}>
                              {location.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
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
                      <div className="flex items-center gap-2">
                        <FormControl>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={(field.value as string) || "#6366f1"}
                              onChange={(e) => {
                                const value = e.target.value;
                                field.onChange(value);
                                setEventColor(value);
                              }}
                              className="h-10 w-20 rounded-md border border-input cursor-pointer"
                              data-testid="input-event-color"
                            />
                            <Input
                              {...field}
                              value={(field.value as string) || ""}
                              onChange={(e) => {
                                const value = e.target.value;
                                field.onChange(value);
                                setEventColor(value);
                              }}
                              placeholder="#6366f1"
                              className="flex-1"
                              data-testid="input-event-color-text"
                            />
                          </div>
                        </FormControl>
                      </div>
                      <FormMessage />
                      {creationMode === "one-off" && selectedActivityId && activityColor && (
                        <p className="text-xs text-muted-foreground">
                          Цвет по умолчанию из шаблона: {activityColor}
                        </p>
                      )}
                    </FormItem>
                  )}
                />

                {/* Поле "На основе шаблона" только для режима one-off */}
                {creationMode === "one-off" && (
                  <div className="space-y-2">
                    <Label htmlFor="activity-template-select">На основе шаблона</Label>
                    <Select 
                      value={selectedActivityId || "none"} 
                      onValueChange={handleActivityChange}
                    >
                      <SelectTrigger id="activity-template-select">
                        <SelectValue placeholder="Без шаблона" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Без шаблона</SelectItem>
                        {activities.map((activity) => (
                          <SelectItem key={activity.id} value={activity.id}>
                            {getActivityTitle(activity)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selectedActivityId && selectedActivityId !== "none" && selectedActivity && (
                      <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-md">
                        <p className="text-sm font-medium text-blue-900 dark:text-blue-100 mb-1">
                          Настройки загружены из шаблона "{getActivityTitle(selectedActivity)}"
                        </p>
                        <p className="text-xs text-blue-700 dark:text-blue-300">
                          Вы можете изменить их для этого конкретного события. Участники заполнены автоматически.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>

              {/* Вкладка 2: Расписание */}
              <TabsContent value="schedule" className="space-y-4 px-1">
                {creationMode === "one-off" ? (
                  // Разовое занятие: ClassSessionInput
                  <>
                    <FormField
                      control={form.control}
                      name="date"
                      render={() => (
                        <FormItem>
                          <FormControl>
                            <ClassSessionInput
                              value={sessionValue}
                              onChange={setSessionValue}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    {/* Скрытые поля для валидации времени */}
                    <FormField
                      control={form.control}
                      name="startTime"
                      render={() => <FormItem className="hidden"><FormMessage /></FormItem>}
                    />
                    <FormField
                      control={form.control}
                      name="endTime"
                      render={({ fieldState }) => (
                        <FormItem className={fieldState.error ? "" : "hidden"}>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    {selectedActivityId && selectedActivity && activityScheduleSlots.length > 0 && (
                      <div className="space-y-2 p-3 border rounded-md bg-muted/30">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Label className="text-sm font-medium">Расписание шаблона:</Label>
                          <div className="flex flex-wrap gap-1.5">
                            {activityScheduleSlots.map((slot, idx) => (
                              <Badge key={idx} variant="outline" className="text-xs">
                                {getDayName(slot.dayOfWeek)} {slot.startTime}-{slot.endTime}
                              </Badge>
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Для разового занятия выберите дату и время выше. Участники из шаблона уже добавлены.
                        </p>
                      </div>
                    )}
                  </>
                ) : (
                  // Серия занятий: ScheduleBuilder
                  <div className="space-y-4">
                    <ScheduleBuilder 
                      value={scheduleConfig ?? undefined} 
                      onChange={setScheduleConfig} 
                    />
                    {!scheduleConfig?.rrule && !scheduleConfig?.daySlots?.length && (
                      <p className="text-sm text-muted-foreground">
                        Выберите дни недели и время для создания регулярного расписания.
                      </p>
                    )}
                  </div>
                )}
              </TabsContent>

              {/* Вкладка 3: Участники */}
              <TabsContent value="participants" className="space-y-4 px-1">
                {/* Кнопка массового импорта участников из группы (только для разового занятия) */}
                <div className="flex justify-between items-center mb-4">
                  <Label className="text-base font-semibold">Список участников</Label>
                  {creationMode === "one-off" && (
                  <Popover open={importCohortSearchOpen} onOpenChange={setImportCohortSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" className="gap-2">
                        <Users className="h-4 w-4" />
                        Импорт из группы
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-[300px] p-0">
                      <Command>
                        <CommandInput 
                          placeholder="Выберите группу..." 
                          value={importCohortSearchQuery}
                          onValueChange={setImportCohortSearchQuery}
                        />
                        <CommandList>
                          <CommandEmpty>Группы не найдены</CommandEmpty>
                          <CommandGroup>
                            {allCohorts
                              .filter((c) => {
                                if (c.isArchived) return false;
                                if (importCohortSearchQuery) {
                                  return c.name.toLowerCase().includes(importCohortSearchQuery.toLowerCase());
                                }
                                return true;
                              })
                              .map((cohort) => (
                                <CommandItem 
                                  key={cohort.id} 
                                  value={cohort.id}
                                  onSelect={() => handleImportCohort(cohort.id)}
                                >
                                  <Users className="mr-2 h-4 w-4" />
                                  {cohort.name}
                                </CommandItem>
                              ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  )}
                </div>

                {/* Поле "Группы" для one-off убрано — используется кнопка "Импорт из группы" */}

                {/* В режиме series показываем привязку когорт для Activity */}
                {creationMode === "series" && (
                  <div className="space-y-2">
                    <Label>Группы</Label>
                    <Popover open={cohortSearchOpen} onOpenChange={setCohortSearchOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          className="w-full justify-between"
                        >
                          {selectedCohortIds.length > 0 
                            ? `${selectedCohortIds.length} групп${selectedCohortIds.length > 1 ? "ы" : "а"} выбрано`
                            : "Выберите группы..."}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-full p-0" align="start">
                        <Command>
                          <CommandInput 
                            placeholder="Поиск группы..." 
                            value={cohortSearchQuery}
                            onValueChange={setCohortSearchQuery}
                          />
                          <CommandList>
                            <CommandEmpty>Группы не найдены</CommandEmpty>
                            <CommandGroup>
                              {allCohorts
                                .filter((c) => {
                                  if (c.isArchived) return false;
                                  if (cohortSearchQuery) {
                                    return c.name.toLowerCase().includes(cohortSearchQuery.toLowerCase());
                                  }
                                  return true;
                                })
                                .map((cohort) => {
                                  const isSelected = selectedCohortIds.includes(cohort.id);
                                  return (
                                    <CommandItem
                                      key={cohort.id}
                                      value={cohort.id}
                                      onSelect={() => {
                                        if (isSelected) {
                                          setSelectedCohortIds(prev => prev.filter((id: string) => id !== cohort.id));
                                        } else {
                                          setSelectedCohortIds(prev => [...prev, cohort.id]);
                                        }
                                        setCohortSearchOpen(false);
                                      }}
                                    >
                                      <Check
                                        className={cn(
                                          "mr-2 h-4 w-4",
                                          isSelected ? "opacity-100" : "opacity-0"
                                        )}
                                      />
                                      {cohort.name}
                                    </CommandItem>
                                  );
                                })}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    {selectedCohortIds.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {selectedCohortIds.map((cohortId) => {
                          const cohort = allCohorts.find((c) => c.id === cohortId);
                          if (!cohort) return null;
                          return (
                            <Badge
                              key={cohortId}
                              variant="secondary"
                              className="flex items-center gap-1 py-1 text-sm"
                            >
                              <Users className="h-4 w-4" />
                              {cohort.name}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCohortIds(prev => prev.filter((id: string) => id !== cohortId));
                                }}
                                className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </Badge>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Сотрудники */}
                <div className="space-y-2">
                  <Label className={cn(staffError && "text-destructive")}>
                    Сотрудники <span className="text-destructive">*</span>
                  </Label>
                  <Popover open={staffSearchOpen} onOpenChange={setStaffSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        className={cn(
                          "w-full justify-between",
                          staffError && "border-destructive"
                        )}
                      >
                        Добавить сотрудника...
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-full p-0" align="start">
                      <Command shouldFilter={false}>
                        <CommandInput 
                          placeholder="Поиск сотрудника..." 
                          value={staffSearchQuery}
                          onValueChange={setStaffSearchQuery}
                        />
                        <CommandList>
                          <CommandEmpty>Сотрудники не найдены</CommandEmpty>
                          <CommandGroup>
                            {filteredStaff.map((participant) => (
                              <CommandItem
                                key={participant.id}
                                value={`${participant.fullName} ${participant.email || ''} ${ROLE_LABELS[participant.role] || participant.role}`}
                                onSelect={() => handleAddStaff(participant.id)}
                              >
                                <User className="mr-2 h-4 w-4" />
                                {participant.fullName} ({ROLE_LABELS[participant.role] || participant.role})
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  
                  {selectedStaff.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {selectedStaff.map((participant) => {
                        const isFromCohort = selectedCohortId && cohortMembers.staff.includes(participant.id);
                        return (
                          <Badge
                            key={participant.id}
                            variant="secondary"
                            className={cn(
                              "flex items-center gap-1 py-1 text-sm",
                              isFromCohort && "opacity-60"
                            )}
                          >
                            <Users className="h-4 w-4" />
                            {participant.fullName} ({ROLE_LABELS[participant.role] || participant.role})
                            {!isFromCohort && (
                              <button
                                type="button"
                                onClick={() => handleRemoveStaff(participant.id)}
                                className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </Badge>
                        );
                      })}
                    </div>
                  )}
                  {staffError && (
                    <p className="text-sm text-destructive">{staffError}</p>
                  )}
                </div>

                {/* Ученики */}
                <div className="space-y-2">
                  <Label>Ученики</Label>
                  <Popover open={studentSearchOpen} onOpenChange={setStudentSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        className="w-full justify-between"
                      >
                        Добавить ученика...
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-full p-0" align="start">
                      <Command shouldFilter={false}>
                        <CommandInput 
                          placeholder="Поиск ученика..." 
                          value={studentSearchQuery}
                          onValueChange={setStudentSearchQuery}
                        />
                        <CommandList>
                          <CommandEmpty>Ученики не найдены</CommandEmpty>
                          <CommandGroup>
                            {filteredStudents.map((participant) => (
                              <CommandItem
                                key={participant.id}
                                value={`${participant.fullName} ${participant.email || ''}`}
                                onSelect={() => handleAddStudent(participant.id)}
                              >
                                <User className="mr-2 h-4 w-4" />
                                {participant.fullName}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  
                  {selectedStudents.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {selectedStudents.map((participant) => {
                        // Проверяем, есть ли платеж для этого ученика (для прошедших событий)
                        const attendanceRecord = attendanceData?.records?.find(
                          r => r.studentId === participant.id
                        );
                        const hasPayment = !!attendanceRecord?.paymentId;
                        // Все участники редактируемы, кроме случаев с платежами
                        const canRemove = !hasPayment;
                        
                        return (
                          <Badge
                            key={participant.id}
                            variant="secondary"
                            className="flex items-center gap-1 py-1 text-sm"
                          >
                            <User className="h-4 w-4" />
                            {participant.fullName}
                            {hasPayment && (
                              <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">
                                (Оплачено)
                              </span>
                            )}
                            {canRemove && (
                              <button
                                type="button"
                                onClick={() => handleRemoveStudent(participant.id)}
                                className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                                disabled={removeAttendeeMutation.isPending}
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                            {!canRemove && (
                              <span className="ml-1 text-xs text-muted-foreground" title="Нельзя удалить: запись связана с платежом">
                                🔒
                              </span>
                            )}
                          </Badge>
                        );
                      })}
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                data-testid="button-cancel-event"
              >
                Отмена
              </Button>
              <Button
                type="submit"
                disabled={createEventMutation.isPending || (isEditMode && event && (
                  attendanceLoading || 
                  participantsLoading || 
                  (event?.activityId && assignmentsLoading)
                ))}
                data-testid={isEditMode ? "button-update-event" : "button-create-event"}
              >
                {createEventMutation.isPending || (isEditMode && event && (
                  attendanceLoading || 
                  participantsLoading || 
                  (event?.activityId && assignmentsLoading)
                ))
                  ? (isEditMode ? ((attendanceLoading || participantsLoading || (event?.activityId && assignmentsLoading)) ? "Загрузка данных..." : "Обновление...") : "Создание...") 
                  : (isEditMode ? "Сохранить изменения" : "Создать событие")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
