import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { 
  Form, 
  FormControl, 
  FormField, 
  FormItem, 
  FormLabel, 
  FormMessage 
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Mail, Phone, Trash2, Users, User as UserIcon, ArrowUpDown, Key, Eye, EyeOff, AlertTriangle, Copy, Check, ChevronsUpDown, X, Calendar as CalendarIcon } from "lucide-react";
import { SiTelegram } from "react-icons/si";
import { format, parse } from "date-fns";
import { ru } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import { DialogDescription, DialogFooter } from "@/components/ui/dialog";
// import type { Group } from "@shared/schema"; // TODO: Использовать после реализации API групп
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/contexts/auth-context";
import {
  getParticipants,
  getRoles,
  createParticipant,
  updateParticipant,
  deleteParticipant,
  type ParticipantResponse,
  type Role,
} from "@/lib/api-participants";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  createUserFormSchema,
  createUserFormSchemaWithRoles,
  updateUserFormSchema,
  publicRegistrationFormSchema,
  transformPublicRegistrationToAPI,
  type CreateUserFormData,
  type UpdateUserFormData,
  type PublicRegistrationFormData,
} from "@/lib/user-schemas";
import { usePermissions, useRole } from "@/hooks/use-permissions";
import { canEditUser, getActiveRoleName, getRoleLevel } from "@/lib/permissions";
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
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { PermissionGate } from "@/components/permission-gate";


const ROLE_LABELS: Record<string, string> = {
  Owner: "Владелец",
  Admin: "Администратор",
  Trainer: "Тренер",
  Student: "Ученик",
  Parent: "Родитель",
};

export default function Participants() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedParticipant, setSelectedParticipant] = useState<ParticipantResponse | null>(null);
  const [participantToDelete, setParticipantToDelete] = useState<ParticipantResponse | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPasswordCreate, setShowConfirmPasswordCreate] = useState(false);
  const [hasInteractedWithConfirmPassword, setHasInteractedWithConfirmPassword] = useState(false);
  const [hasInteractedWithConfirmPasswordEdit, setHasInteractedWithConfirmPasswordEdit] = useState(false);
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [sortColumn, setSortColumn] = useState<"name" | "role">("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [searchQuery, setSearchQuery] = useState("");
  const [isPublicForm, setIsPublicForm] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [selectedRoleForLink, setSelectedRoleForLink] = useState<string>("");
  const [childSearchOpen, setChildSearchOpen] = useState(false);
  const [childSearchQuery, setChildSearchQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [birthDateInputText, setBirthDateInputText] = useState("");
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const { userProfile } = useAuth();
  const permissions = usePermissions();
  const currentRole = useRole();
  const [location, setLocation] = useLocation();
  
  // Определяем, какие типы участников пользователь может видеть на основе разрешений
  const canViewStaff = permissions.participants?.viewStaff ?? false;
  const canViewStudents = permissions.participants?.viewStudents ?? false;
  const canViewParents = permissions.participants?.viewParents ?? false;
  const canView = permissions.participants?.view ?? false;

  // Определяем, показывать ли только персонал (если нет прав на просмотр студентов и родителей)
  const showOnlyStaff = canViewStaff && !canViewStudents && !canViewParents;

  const { data: participants = [], isLoading } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: getParticipants,
  });

  const { data: roles = [] } = useQuery<Role[]>({
    queryKey: ["/api/roles"],
    queryFn: getRoles,
  });

  // Получаем роль по умолчанию (Student) для публичной регистрации
  const defaultRole = useMemo(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const roleIdFromUrl = searchParams.get('roleId');
    
    if (roleIdFromUrl) {
      return roles.find(r => r.id === roleIdFromUrl);
    }
    
    return roles.find(r => r.name === "Student");
  }, [roles, location]);

  // TODO: Использовать API групп после реализации модуля Groups
  // const { data: classes = [] } = useQuery<Group[]>({
  //   queryKey: ["/api/groups"],
  // });

  const filteredAndSortedOrganizationMembers = useMemo(() => {
    // Если нет базового разрешения на просмотр, возвращаем пустой массив
    if (!canView) {
      return [];
    }

    let filtered = participants;

    // Фильтруем по разрешениям просмотра различных типов участников
    const visibleRoles: string[] = [];
    
    if (canViewStaff) {
      visibleRoles.push("Admin", "Trainer");
    }
    if (canViewStudents) {
      visibleRoles.push("Student");
    }
    if (canViewParents) {
      visibleRoles.push("Parent");
    }
    // Owner всегда виден, если есть базовое разрешение view
    if (canView) {
      visibleRoles.push("Owner");
    }

    // Фильтруем только те роли, которые пользователь может видеть
    if (visibleRoles.length > 0) {
      filtered = filtered.filter(p => visibleRoles.includes(p.role));
    } else {
      // Если нет разрешений на просмотр конкретных типов, возвращаем пустой массив
      filtered = [];
    }

    // Применяем фильтр по роли (если выбран)
    if (roleFilter !== "all") {
      filtered = filtered.filter(p => p.role === roleFilter);
    }

    // Применяем поисковый запрос
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(p => 
        p.fullName.toLowerCase().includes(query) ||
        (p.email?.toLowerCase() || '').includes(query) ||
        (p.phone?.toLowerCase() || '').includes(query)
      );
    }

    const sorted = [...filtered].sort((a, b) => {
      let aValue = sortColumn === "name" ? a.fullName : ROLE_LABELS[a.role];
      let bValue = sortColumn === "name" ? b.fullName : ROLE_LABELS[b.role];
      
      if (sortDirection === "asc") {
        return aValue.localeCompare(bValue, 'ru');
      } else {
        return bValue.localeCompare(aValue, 'ru');
      }
    });

    return sorted;
  }, [participants, roleFilter, sortColumn, sortDirection, searchQuery, canView, canViewStaff, canViewStudents, canViewParents]);

  // Форма для администраторов
  // Создаем схему с условной валидацией для роли Parent
  const createSchema = useMemo(() => {
    if (selectedParticipant) {
      return updateUserFormSchema;
    }
    // Используем функцию createUserFormSchemaWithRoles с передачей списка ролей
    return createUserFormSchemaWithRoles(roles);
  }, [selectedParticipant, roles]);

  const adminForm = useForm<CreateUserFormData | UpdateUserFormData>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      login: "",
      fullName: "",
      roleId: "",
      childId: "",
      email: "",
      password: "",
      confirmPassword: "",
      phone: "",
      telegram: "",
      bio: "",
      position: "",
      birthDate: "",
    },
  });

  // Отслеживаем выбранную роль для условного отображения поля выбора ученика
  const selectedRoleId = adminForm.watch("roleId");
  const selectedRole = roles.find(r => r.id === selectedRoleId);
  const isParentRole = selectedRole?.name === "Parent";
  const isEditingParent = selectedParticipant && selectedParticipant.role === "Parent";

  // Синхронизация текстового поля даты рождения с значением формы (календарь / загрузка участника)
  const watchedBirthDate = adminForm.watch("birthDate");
  useEffect(() => {
    if (!watchedBirthDate) {
      setBirthDateInputText("");
      return;
    }
    try {
      const d = watchedBirthDate.includes("T")
        ? new Date(watchedBirthDate)
        : parse(watchedBirthDate, "yyyy-MM-dd", new Date());
      if (!isNaN(d.getTime())) {
        setBirthDateInputText(format(d, "dd.MM.yyyy", { locale: ru }));
      } else {
        setBirthDateInputText("");
      }
    } catch {
      setBirthDateInputText("");
    }
  }, [watchedBirthDate]);

  // Фильтруем учеников для выбора
  const availableStudents = useMemo(() => {
    return participants.filter(p => p.role === "Student");
  }, [participants]);

  const filteredStudents = useMemo(() => {
    if (!childSearchQuery) return availableStudents;
    const query = childSearchQuery.toLowerCase();
    return availableStudents.filter(p => 
      p.fullName.toLowerCase().includes(query) ||
      (p.email?.toLowerCase() || '').includes(query)
    );
  }, [availableStudents, childSearchQuery]);

  // Получаем выбранного ученика для отображения
  const selectedChildId = adminForm.watch("childId");
  const selectedChild = availableStudents.find(p => p.id === selectedChildId);

  // Форма для публичной регистрации
  const publicForm = useForm<PublicRegistrationFormData>({
    resolver: zodResolver(publicRegistrationFormSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      login: "",
      password: "",
      confirmPassword: "",
      email: "",
      phone: "",
      telegram: "",
    },
  });

  // Отслеживаем значения паролей для динамической проверки (админская форма)
  const adminPassword = adminForm.watch("password");
  const adminConfirmPassword = adminForm.watch("confirmPassword");
  const newPassword = adminForm.watch("newPassword");
  const adminConfirmPasswordEdit = adminForm.watch("confirmPassword");
  
  // Для публичной формы отслеживаем отдельно
  const publicPassword = publicForm.watch("password");
  const publicConfirmPassword = publicForm.watch("confirmPassword");

  const createMutation = useMutation({
    mutationFn: createParticipant,
    onSuccess: () => {
      // Инвалидируем все запросы, связанные с участниками
      queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
      // Также инвалидируем все специфичные запросы для участников
      queryClient.invalidateQueries({ 
        predicate: (query) => query.queryKey[0] === "/api/participants"
      });
      
      if (isPublicForm) {
        toast({
          title: "Регистрация завершена",
          description: "Ваш аккаунт успешно создан. Теперь вы можете войти в систему.",
        });
      } else {
      toast({
        title: "Успешно",
        description: "Пользователь успешно создан",
      });
      }
      
      setIsDialogOpen(false);
      
      // Очищаем URL параметры
      if (isPublicForm) {
        const url = new URL(window.location.href);
        url.searchParams.delete('public');
        url.searchParams.delete('roleId');
        window.history.replaceState({}, '', url.toString());
        setIsPublicForm(false);
        publicForm.reset();
      } else {
        adminForm.reset();
      }
    },
    onError: (error: any) => {
      // Извлекаем сообщение об ошибке из ответа сервера
      let errorMessage = isPublicForm 
        ? "Не удалось завершить регистрацию" 
        : "Не удалось создать пользователя";
      
      // Проверяем различные варианты структуры ошибки
      if (error?.response?.data?.error) {
        errorMessage = error.response.data.error;
      } else if (error?.data?.error) {
        errorMessage = error.data.error;
      } else if (error?.message) {
        errorMessage = error.message;
      }
      
      // Специальные сообщения для публичной формы
      if (isPublicForm && errorMessage.includes("логин")) {
        errorMessage = "Этот логин уже занят. Выберите другой.";
      }
      
      toast({
        title: "Ошибка",
        description: errorMessage,
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateUserFormData }) =>
      updateParticipant(id, data),
    onSuccess: (_, variables) => {
      // Инвалидируем все запросы, связанные с участниками
      queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
      // Инвалидируем специфичный запрос для обновленного участника
      queryClient.invalidateQueries({ queryKey: ["/api/participants", variables.id] });
      // Также инвалидируем все запросы, начинающиеся с "/api/participants"
      queryClient.invalidateQueries({ 
        predicate: (query) => query.queryKey[0] === "/api/participants"
      });
      toast({
        title: "Успешно",
        description: "Пользователь успешно обновлен",
      });
      setIsDialogOpen(false);
      setSelectedParticipant(null);
      adminForm.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error?.message || "Не удалось обновить пользователя",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteParticipant,
    onSuccess: () => {
      // Инвалидируем все запросы, связанные с участниками
      // Это автоматически инвалидирует как ["/api/participants"], так и ["/api/participants", id]
      queryClient.invalidateQueries({ 
        predicate: (query) => query.queryKey[0] === "/api/participants"
      });
      toast({
        title: "Успешно",
        description: "Пользователь успешно удален",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error?.message || "Не удалось удалить пользователя",
        variant: "destructive",
      });
    },
  });

  const handleOpenDialog = (participant?: ParticipantResponse) => {
    if (participant) {
      // Редактирование - всегда используем админскую форму
      setIsPublicForm(false);
      setSelectedParticipant(participant);
      setIsChangingPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setHasInteractedWithConfirmPasswordEdit(false);
      adminForm.reset({
        login: participant.login ?? "",
        fullName: participant.fullName,
        roleId: participant.roleId,
        childId: participant.childId ?? "",
        email: participant.email ?? "",
        phone: participant.phone ?? "",
        telegram: participant.telegram ?? "",
        bio: participant.bio ?? "",
        position: participant.position ?? "",
        birthDate: participant.birthDate ?? "",
        newPassword: "",
        confirmPassword: "",
      });
    } else {
      // Создание нового пользователя
      setSelectedParticipant(null);
      setIsChangingPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setShowPassword(false);
      setShowConfirmPasswordCreate(false);
      setHasInteractedWithConfirmPassword(false);
      
      if (isPublicForm) {
        // Публичная форма
        publicForm.reset({
          firstName: "",
          lastName: "",
          login: "",
          password: "",
          confirmPassword: "",
          email: "",
          phone: "",
          telegram: "",
        });
      } else {
        // Админская форма
        adminForm.reset({
        login: "",
        fullName: "",
        roleId: "",
        childId: "",
        email: "",
        password: "",
        confirmPassword: "",
        phone: "",
        telegram: "",
        bio: "",
        position: "",
        birthDate: "",
      });
      }
    }
    setIsDialogOpen(true);
  };

  // Обработчик для публичной формы
  const handlePublicSubmit = async (data: PublicRegistrationFormData) => {
    if (!defaultRole) {
      toast({
        title: "Ошибка",
        description: "Не удалось определить роль по умолчанию",
        variant: "destructive",
      });
      return;
    }

    // Получаем organizationId из активной организации пользователя
    const organizationId = userProfile?.organizations?.[0]?.id;
    if (!organizationId) {
      toast({
        title: "Ошибка",
        description: "Не удалось определить организацию",
        variant: "destructive",
      });
      return;
    }

    try {
      const apiData = transformPublicRegistrationToAPI(data, defaultRole.id, organizationId);
      // Добавляем confirmPassword для совместимости с типом CreateUserFormData
      const createData: CreateUserFormData = {
        ...apiData,
        confirmPassword: data.confirmPassword,
      } as CreateUserFormData;
      await createMutation.mutateAsync(createData);
    } catch (error) {
      // Ошибка уже обработана в createMutation
    }
  };

  const handleSubmit = (data: CreateUserFormData | UpdateUserFormData | PublicRegistrationFormData) => {
    console.log("[Participants] handleSubmit вызван", { isPublicForm, selectedParticipant: !!selectedParticipant, keys: Object.keys(data) });
    if (isPublicForm && !selectedParticipant) {
      // Публичная регистрация
      handlePublicSubmit(data as PublicRegistrationFormData);
    } else if (selectedParticipant) {
      // Редактирование
      updateMutation.mutate({ id: selectedParticipant.id, data: data as UpdateUserFormData });
    } else {
      // Создание администратором
      createMutation.mutate(data as CreateUserFormData);
    }
  };

  // Обработка URL параметров для публичной формы
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const isPublic = searchParams.get('public') === 'true';
    
    if (isPublic && !isPublicForm && !isDialogOpen) {
      setIsPublicForm(true);
      handleOpenDialog();
    } else if (!isPublic && isPublicForm && !isDialogOpen) {
      setIsPublicForm(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  // Функция для копирования ссылки регистрации
  const copyRegistrationLink = async () => {
    const baseUrl = window.location.origin;
    
    // Получаем organizationId из активной организации пользователя
    const organizationId = userProfile?.organizations?.[0]?.id;
    
    if (!organizationId) {
      toast({
        title: "Ошибка",
        description: "Не удалось определить организацию",
        variant: "destructive",
      });
      return;
    }
    
    // Проверяем, что роль выбрана
    if (!selectedRoleForLink) {
      toast({
        title: "Ошибка",
        description: "Выберите роль для регистрации",
        variant: "destructive",
      });
      return;
    }
    
    // Формируем ссылку на отдельную страницу регистрации
    const params = new URLSearchParams();
    params.append('organizationId', organizationId);
    params.append('roleId', selectedRoleForLink);
    
    const registrationUrl = `${baseUrl}/register?${params.toString()}`;
    
    try {
      await navigator.clipboard.writeText(registrationUrl);
      setLinkCopied(true);
      toast({
        title: "Ссылка скопирована",
        description: "Ссылка для регистрации скопирована в буфер обмена",
      });
      setTimeout(() => setLinkCopied(false), 2000);
    } catch (err) {
      toast({
        title: "Ошибка",
        description: "Не удалось скопировать ссылку",
        variant: "destructive",
      });
    }
  };

  // Получаем доступные роли для создания ссылки регистрации
  const availableRolesForLink = useMemo(() => {
    return roles.filter((role) => {
      // Исключаем Owner - его нельзя создавать через публичную регистрацию
      if (role.name === "Owner") {
        return false;
      }
      
      // Фильтруем по разрешениям создания
      if (role.name === "Admin" || role.name === "Trainer") {
        return permissions.participants?.createStaff ?? false;
      }
      if (role.name === "Student") {
        return permissions.participants?.createStudents ?? false;
      }
      if (role.name === "Parent") {
        return permissions.participants?.createParents ?? false;
      }
      
      return true;
    });
  }, [roles, permissions]);

  // Устанавливаем роль по умолчанию при загрузке
  useEffect(() => {
    if (availableRolesForLink.length > 0 && !selectedRoleForLink) {
      // По умолчанию выбираем Student, если доступен
      const defaultRole = availableRolesForLink.find(r => r.name === "Student");
      if (defaultRole) {
        setSelectedRoleForLink(defaultRole.id);
      } else {
        // Иначе выбираем первую доступную роль
        setSelectedRoleForLink(availableRolesForLink[0].id);
      }
    }
  }, [availableRolesForLink, selectedRoleForLink]);

  const handleDelete = (participant?: ParticipantResponse) => {
    const targetParticipant = participant || selectedParticipant;
    if (targetParticipant) {
      setParticipantToDelete(targetParticipant);
      setIsDeleteDialogOpen(true);
    }
  };

  const confirmDelete = () => {
    if (participantToDelete) {
      const deletedId = participantToDelete.id;
      deleteMutation.mutate(deletedId);
      setIsDeleteDialogOpen(false);
      setParticipantToDelete(null);
      // Если удаляли редактируемого участника, закрываем диалог редактирования
      if (selectedParticipant?.id === deletedId) {
        setIsDialogOpen(false);
        setSelectedParticipant(null);
      }
    }
  };

  const getInitials = (name: string) => {
    const parts = name.split(" ");
    return parts.map(p => p[0]).join("").slice(0, 2).toUpperCase();
  };

  const toggleSort = (column: "name" | "role") => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  // Проверка: может ли текущий пользователь редактировать данного участника
  const canEditParticipant = (participant: ParticipantResponse): boolean => {
    if (!userProfile || !currentRole) return false;
    
    // Всегда можно редактировать свой профиль (если есть разрешение edit)
    if (participant.userId === userProfile.user.id) {
      return permissions.participants?.edit ?? false;
    }
    
    // Проверяем базовое разрешение на редактирование
    if (!permissions.participants?.edit) return false;
    
    const activeRoleName = getActiveRoleName(userProfile);
    const currentLevel = getRoleLevel(activeRoleName);
    const targetLevel = getRoleLevel(participant.role);
    
    // Owner всегда может редактировать (кроме других Owner)
    if (currentRole === "Owner") {
      return participant.role !== "Owner";
    }
    
    // Если целевой пользователь того же ранга
    if (currentLevel === targetLevel) {
      return permissions.participants?.editOwnRank ?? false;
    }
    
    // Если целевой пользователь ниже по рангу
    if (currentLevel > targetLevel) {
      return permissions.participants?.editLowerRanks ?? false;
    }
    
    // Если целевой пользователь выше по рангу
    if (currentLevel < targetLevel) {
      return permissions.participants?.editHigherRanks ?? false;
    }
    
    return false;
  };

  // Проверка: может ли текущий пользователь удалить данного участника
  const canDeleteParticipant = (participant: ParticipantResponse): boolean => {
    if (!userProfile || !currentRole) return false;
    
    // Нельзя удалить самого себя
    if (participant.userId === userProfile.user.id) {
      return false;
    }
    
    // Проверяем базовое разрешение на удаление
    if (!permissions.participants?.delete) return false;
    
    // Owner нельзя удалить
    if (participant.role === "Owner") {
      return false;
    }
    
    const activeRoleName = getActiveRoleName(userProfile);
    const currentLevel = getRoleLevel(activeRoleName);
    const targetLevel = getRoleLevel(participant.role);
    
    // Если целевой пользователь того же ранга
    if (currentLevel === targetLevel) {
      return permissions.participants?.deleteOwnRank ?? false;
    }
    
    // Если целевой пользователь ниже по рангу
    if (currentLevel > targetLevel) {
      return permissions.participants?.deleteLowerRanks ?? false;
    }
    
    return false;
  };

  // Проверка: может ли просматривать профиль
  // Просмотр профилей доступен всем пользователям по умолчанию
  const canViewProfile = (participant: ParticipantResponse): boolean => {
    if (!userProfile || !currentRole) return false;
    
    // Всегда можно просматривать свой профиль
    if (participant.userId === userProfile.user.id) {
      return true;
    }
    
    // Просмотр профилей доступен всем пользователям
    // Разрешение viewProfile по умолчанию true, но проверяем на всякий случай
    return permissions.participants?.viewProfile ?? true;
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-2">
              {showOnlyStaff ? "Персонал" : "Пользователи"}
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base">
              {showOnlyStaff ? "Просмотр профилей сотрудников" : "Управление пользователями клуба"}
            </p>
          </div>
        </div>
        {permissions.participants?.create && (
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <Button onClick={() => handleOpenDialog()} data-testid="button-create-participant" className="w-full sm:w-auto">
              <Plus className="h-4 w-4" />
              Добавить пользователя
            </Button>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              <Select 
                value={selectedRoleForLink} 
                onValueChange={setSelectedRoleForLink}
                disabled={availableRolesForLink.length === 0}
              >
                <SelectTrigger className="w-full sm:w-[200px]" data-testid="select-registration-role">
                  <SelectValue placeholder="Выберите роль" />
                </SelectTrigger>
                <SelectContent>
                  {availableRolesForLink.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {ROLE_LABELS[role.name] || role.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button 
                variant="outline" 
                onClick={copyRegistrationLink}
                className="w-full sm:w-auto"
                disabled={!selectedRoleForLink || availableRolesForLink.length === 0}
                data-testid="button-copy-registration-link"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-4 w-4 mr-2" />
                    Скопировано
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 mr-2" />
                    Ссылка для регистрации
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        <Dialog open={isDialogOpen} onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            // Очищаем URL параметры при закрытии
            const url = new URL(window.location.href);
            url.searchParams.delete('public');
            url.searchParams.delete('roleId');
            window.history.replaceState({}, '', url.toString());
            setIsPublicForm(false);
          }
        }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {isPublicForm 
                  ? "Регистрация в клубе" 
                  : selectedParticipant 
                    ? "Редактировать пользователя" 
                    : "Новый пользователь"}
              </DialogTitle>
              {isPublicForm && (
                <DialogDescription>
                  Заполните форму для регистрации в клубе. После регистрации вы сможете войти в систему.
                </DialogDescription>
              )}
            </DialogHeader>

            {isPublicForm && !selectedParticipant ? (
              <Form {...publicForm}>
                <form onSubmit={publicForm.handleSubmit(handleSubmit)} className="space-y-4 px-1">
                  {/* ПУБЛИЧНАЯ ФОРМА РЕГИСТРАЦИИ */}
                  <>
                    <div className="grid grid-cols-2 gap-4">
                <FormField
                        control={publicForm.control}
                        name="firstName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Имя <span className="text-destructive">*</span></FormLabel>
                            <FormControl>
                              <Input {...field} placeholder="Иван" data-testid="input-first-name" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={publicForm.control}
                        name="lastName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Фамилия <span className="text-destructive">*</span></FormLabel>
                            <FormControl>
                              <Input {...field} placeholder="Иванов" data-testid="input-last-name" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={publicForm.control}
                      name="login"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Логин <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <Input 
                              {...field} 
                              placeholder="Уникальный логин для входа"
                              data-testid="input-public-login"
                            />
                          </FormControl>
                          <p className="text-xs text-muted-foreground mt-1">
                            Логин может содержать только буквы, цифры и подчеркивание (3-50 символов)
                          </p>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={publicForm.control}
                      name="password"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Пароль <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showPassword ? "text" : "password"} 
                                {...field} 
                                placeholder="Минимум 8 символов"
                                data-testid="input-public-password"
                                className="pr-10"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                tabIndex={-1}
                              >
                                {showPassword ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </FormControl>
                          <p className="text-xs text-muted-foreground mt-1">
                            Пароль должен содержать минимум 8 символов
                          </p>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={publicForm.control}
                      name="confirmPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Подтвердите пароль <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showConfirmPasswordCreate ? "text" : "password"} 
                                {...field} 
                                placeholder="Повторите пароль"
                                data-testid="input-public-confirm-password"
                                className="pr-10"
                                onChange={(e) => {
                                  field.onChange(e);
                                  setHasInteractedWithConfirmPassword(true);
                                }}
                                onBlur={field.onBlur}
                              />
                              <button
                                type="button"
                                onClick={() => setShowConfirmPasswordCreate(!showConfirmPasswordCreate)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                tabIndex={-1}
                              >
                                {showConfirmPasswordCreate ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </FormControl>
                          {hasInteractedWithConfirmPassword && publicPassword !== publicConfirmPassword && (
                            <p className="text-sm text-destructive mt-1">
                              Пароли не совпадают
                            </p>
                          )}
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={publicForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Email</FormLabel>
                          <FormControl>
                            <Input 
                              type="email" 
                              {...field} 
                              value={field.value || ""}
                              placeholder="ivan@example.com"
                              data-testid="input-public-email"
                            />
                          </FormControl>
                          <p className="text-xs text-muted-foreground mt-1">
                            Укажите хотя бы один способ связи (email, телефон или Telegram)
                          </p>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={publicForm.control}
                      name="phone"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Телефон</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} placeholder="+7 (999) 123-45-67" data-testid="input-public-phone" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={publicForm.control}
                      name="telegram"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center gap-2">
                            <SiTelegram className="h-4 w-4" />
                            Telegram
                          </FormLabel>
                          <FormControl>
                            <Input 
                              {...field} 
                              value={field.value || ""} 
                              placeholder="username"
                              data-testid="input-public-telegram"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="p-4 bg-muted/50 rounded-lg text-sm text-muted-foreground">
                      <p>
                        После регистрации вы сможете войти в систему используя указанный логин и пароль. 
                        Администратор может изменить вашу роль или добавить дополнительную информацию при необходимости.
                      </p>
                    </div>
                  </>
                </form>
              </Form>
            ) : (
              <Form {...adminForm}>
                <form
                  onSubmit={(e) => {
                    // Синхронизируем ввод даты рождения в форму до валидации (если пользователь не делал blur)
                    const trimmed = birthDateInputText.trim();
                    if (trimmed) {
                      try {
                        const parsed = parse(trimmed, "dd.MM.yyyy", new Date(), { locale: ru });
                        if (!isNaN(parsed.getTime())) {
                          adminForm.setValue("birthDate", format(parsed, "yyyy-MM-dd"));
                        }
                      } catch {
                        // оставляем текущее значение формы
                      }
                    } else {
                      adminForm.setValue("birthDate", "");
                    }
                    adminForm.handleSubmit(handleSubmit, (errors) => {
                      console.log("[Participants] Ошибки валидации формы", errors);
                    })(e);
                  }}
                  className="space-y-4 px-1"
                >
                  {/* АДМИНИСТРАТОРСКАЯ ФОРМА */}
                  <FormField
                    control={adminForm.control}
                  name="fullName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Имя <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input {...field} data-testid="input-participant-name" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                      control={adminForm.control}
                  name="login"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Логин <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          placeholder="Уникальный логин для входа"
                          data-testid="input-participant-login"
                          disabled={
                            !!selectedParticipant &&
                            !canEditParticipant(selectedParticipant)
                          }
                        />
                      </FormControl>
                      <p className="text-xs text-muted-foreground mt-1">
                        Логин используется для входа в систему.
                        {selectedParticipant && !canEditParticipant(selectedParticipant)
                          ? " У вас нет прав, чтобы изменить логин этого пользователя."
                          : " При изменении пользователь будет входить по новому логину."}
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                      control={adminForm.control}
                  name="roleId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Роль <span className="text-destructive">*</span></FormLabel>
                      <Select 
                        onValueChange={field.onChange} 
                        value={field.value}
                        disabled={selectedParticipant?.role === "Owner"}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-participant-role">
                            <SelectValue placeholder="Выберите роль" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {roles
                            .filter((role) => {
                              // Показываем "Владелец" только если редактируем владельца
                              if (role.name === "Owner") {
                                return selectedParticipant?.role === "Owner";
                              }
                              
                              // При создании нового пользователя фильтруем по разрешениям создания
                              if (!selectedParticipant) {
                                if (role.name === "Admin" || role.name === "Trainer") {
                                  return permissions.participants?.createStaff ?? false;
                                }
                                if (role.name === "Student") {
                                  return permissions.participants?.createStudents ?? false;
                                }
                                if (role.name === "Parent") {
                                  return permissions.participants?.createParents ?? false;
                                }
                              }
                              
                              // При редактировании проверяем, можем ли мы изменить роль на эту
                              if (selectedParticipant) {
                                // Всегда показываем текущую роль пользователя
                                if (role.id === selectedParticipant.roleId) {
                                  return true;
                                }
                                
                                // Нельзя менять роль на Owner
                                if (role.name === "Owner") {
                                  return false;
                                }
                                
                                // Проверяем разрешение на смену роли
                                if (!permissions.participants?.changeRole) {
                                  return false;
                                }
                                
                                // Проверяем, можем ли мы редактировать пользователя с такой ролью
                                const targetLevel = getRoleLevel(role.name);
                                const currentLevel = getRoleLevel(currentRole);
                                
                                if (currentLevel === targetLevel) {
                                  return permissions.participants?.editOwnRank ?? false;
                                }
                                if (currentLevel > targetLevel) {
                                  return permissions.participants?.editLowerRanks ?? false;
                                }
                                return false;
                              }
                              
                              return true;
                            })
                            .map((role) => (
                              <SelectItem key={role.id} value={role.id}>
                                {ROLE_LABELS[role.name] || role.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {isParentRole && (
                  <FormField
                    control={adminForm.control}
                    name="childId"
                    rules={{ required: "Выберите ученика для привязки родителя" }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Привязать к ученику <span className="text-destructive">*</span></FormLabel>
                        <Popover open={childSearchOpen} onOpenChange={setChildSearchOpen}>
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
                                {selectedChild ? selectedChild.fullName : "Выберите ученика..."}
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-full p-0" align="start">
                            <Command shouldFilter={false}>
                              <CommandInput 
                                placeholder="Поиск ученика..." 
                                value={childSearchQuery}
                                onValueChange={setChildSearchQuery}
                              />
                              <CommandList>
                                <CommandEmpty>Ученики не найдены</CommandEmpty>
                                <CommandGroup>
                                  {filteredStudents.map((student) => (
                                    <CommandItem
                                      key={student.id}
                                      value={`${student.fullName} ${student.email || ''}`}
                                      onSelect={() => {
                                        field.onChange(student.id);
                                        setChildSearchOpen(false);
                                        setChildSearchQuery("");
                                      }}
                                    >
                                      <UserIcon className="mr-2 h-4 w-4" />
                                      {student.fullName}
                                      {student.email && (
                                        <span className="text-muted-foreground ml-2">({student.email})</span>
                                      )}
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              </CommandList>
                            </Command>
                          </PopoverContent>
                        </Popover>
                        {selectedChild && (
                          <div className="flex items-center gap-2 mt-2">
                            <Badge variant="secondary" className="flex items-center gap-1">
                              <UserIcon className="h-3 w-3" />
                              {selectedChild.fullName}
                              <button
                                type="button"
                                onClick={() => {
                                  field.onChange("");
                                  setChildSearchQuery("");
                                }}
                                className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          </div>
                        )}
                        <p className="text-xs text-muted-foreground mt-1">
                          {selectedParticipant 
                            ? "Выберите ученика, к которому будет привязан родитель"
                            : "Выберите ученика, к которому будет привязан создаваемый родитель"}
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                      control={adminForm.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input 
                          type="email" 
                          {...field} 
                          value={field.value || ""}
                          placeholder="Необязательно"
                          data-testid="input-participant-email" 
                        />
                      </FormControl>
                      <p className="text-xs text-muted-foreground mt-1">
                        Email опционален. Вход в систему осуществляется по логину и паролю.
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {!selectedParticipant ? (
                  <>
                    <FormField
                        control={adminForm.control}
                      name="password"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Пароль <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showPassword ? "text" : "password"} 
                                {...field} 
                                placeholder="Минимум 8 символов"
                                data-testid="input-participant-password"
                                className="pr-10"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                tabIndex={-1}
                                data-testid="toggle-password-visibility"
                              >
                                {showPassword ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </FormControl>
                          <p className="text-xs text-muted-foreground mt-1">
                            Пароль должен содержать минимум 8 символов
                          </p>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                        control={adminForm.control}
                      name="confirmPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Подтвердите пароль <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showConfirmPasswordCreate ? "text" : "password"} 
                                {...field} 
                                placeholder="Повторите пароль"
                                data-testid="input-participant-confirm-password"
                                className="pr-10"
                                onChange={(e) => {
                                  field.onChange(e);
                                  setHasInteractedWithConfirmPassword(true);
                                }}
                                onBlur={field.onBlur}
                              />
                              <button
                                type="button"
                                onClick={() => setShowConfirmPasswordCreate(!showConfirmPasswordCreate)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                tabIndex={-1}
                                data-testid="toggle-confirm-password-visibility"
                              >
                                {showConfirmPasswordCreate ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </FormControl>
                            {hasInteractedWithConfirmPassword && adminPassword !== adminConfirmPassword && (
                            <p className="text-sm text-destructive mt-1">
                              Пароли не совпадают
                            </p>
                          )}
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                ) : (
                  <div className="space-y-4 p-4 border rounded-lg bg-muted/30">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Key className="h-4 w-4 text-muted-foreground" />
                          <FormLabel className="text-base font-semibold">Изменить пароль</FormLabel>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Оставьте выключенным, если не хотите менять пароль
                        </p>
                      </div>
                      <Switch
                        checked={isChangingPassword}
                        onCheckedChange={(checked) => {
                          setIsChangingPassword(checked);
                          if (!checked) {
                            adminForm.setValue("newPassword", "");
                            adminForm.setValue("confirmPassword", "");
                            setHasInteractedWithConfirmPasswordEdit(false);
                          }
                        }}
                        data-testid="switch-change-password"
                      />
                    </div>
                    
                    {isChangingPassword && (
                      <div className="space-y-4 pt-2">
                        <FormField
                          control={adminForm.control}
                          name="newPassword"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Новый пароль <span className="text-destructive">*</span></FormLabel>
                              <FormControl>
                                <div className="relative">
                                  <Input 
                                    type={showNewPassword ? "text" : "password"} 
                                    {...field} 
                                    placeholder="Минимум 8 символов"
                                    data-testid="input-new-password"
                                    className="pr-10"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowNewPassword(!showNewPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                    tabIndex={-1}
                                    data-testid="toggle-new-password-visibility"
                                  >
                                    {showNewPassword ? (
                                      <EyeOff className="h-4 w-4" />
                                    ) : (
                                      <Eye className="h-4 w-4" />
                                    )}
                                  </button>
                                </div>
                              </FormControl>
                              <p className="text-xs text-muted-foreground mt-1">
                                Пароль должен содержать минимум 8 символов
                              </p>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        
                        <FormField
                          control={adminForm.control}
                          name="confirmPassword"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Подтвердите пароль <span className="text-destructive">*</span></FormLabel>
                              <FormControl>
                                <div className="relative">
                                  <Input 
                                    type={showConfirmPassword ? "text" : "password"} 
                                    {...field} 
                                    placeholder="Повторите пароль"
                                    data-testid="input-confirm-password"
                                    className="pr-10"
                                    onChange={(e) => {
                                      field.onChange(e);
                                      setHasInteractedWithConfirmPasswordEdit(true);
                                    }}
                                    onBlur={field.onBlur}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                    tabIndex={-1}
                                    data-testid="toggle-confirm-password-visibility"
                                  >
                                    {showConfirmPassword ? (
                                      <EyeOff className="h-4 w-4" />
                                    ) : (
                                      <Eye className="h-4 w-4" />
                                    )}
                                  </button>
                                </div>
                              </FormControl>
                              {hasInteractedWithConfirmPasswordEdit && newPassword !== adminConfirmPasswordEdit && (
                                <p className="text-sm text-destructive mt-1">
                                  Пароли не совпадают
                                </p>
                              )}
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    )}
                  </div>
                )}

                <FormField
                    control={adminForm.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Телефон</FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value || ""} data-testid="input-participant-phone" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                    control={adminForm.control}
                  name="telegram"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="flex items-center gap-2">
                        <SiTelegram className="h-4 w-4" />
                        Telegram
                      </FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          value={field.value || ""} 
                          placeholder="username"
                          data-testid="input-participant-telegram" 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                    control={adminForm.control}
                  name="birthDate"
                  render={({ field }) => {
                    let dateValue: Date | undefined = undefined;
                    if (field.value) {
                      try {
                        if (field.value.includes('T')) {
                          dateValue = new Date(field.value);
                        } else {
                          dateValue = parse(field.value, 'yyyy-MM-dd', new Date());
                        }
                        if (isNaN(dateValue.getTime())) {
                          dateValue = undefined;
                        }
                      } catch {
                        dateValue = undefined;
                      }
                    }
                    return (
                      <FormItem>
                        <FormLabel>Дата рождения</FormLabel>
                        <FormControl>
                          <div className="flex gap-2">
                            <Input
                              type="text"
                              placeholder="дд.мм.гггг"
                              value={birthDateInputText}
                              onChange={(e) => setBirthDateInputText(e.target.value)}
                              onBlur={() => {
                                const trimmed = birthDateInputText.trim();
                                if (!trimmed) {
                                  field.onChange("");
                                  return;
                                }
                                try {
                                  const parsed = parse(trimmed, "dd.MM.yyyy", new Date(), { locale: ru });
                                  if (!isNaN(parsed.getTime())) {
                                    field.onChange(format(parsed, "yyyy-MM-dd"));
                                  }
                                } catch {
                                  // Оставляем предыдущее значение при неверном формате
                                }
                              }}
                              className="flex-1"
                              data-testid="input-participant-birthdate"
                            />
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="outline"
                                  type="button"
                                  className="shrink-0 px-3"
                                  aria-label="Выбрать дату в календаре"
                                >
                                  <CalendarIcon className="h-4 w-4" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                  mode="single"
                                  selected={dateValue}
                                  onSelect={(date) => {
                                    if (date) {
                                      field.onChange(format(date, 'yyyy-MM-dd'));
                                    } else {
                                      field.onChange('');
                                    }
                                  }}
                                  initialFocus
                                  locale={ru}
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                        </FormControl>
                        <input
                          type="hidden"
                          {...field}
                          value={field.value || ""}
                        />
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                <FormField
                    control={adminForm.control}
                  name="position"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Должность</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          value={field.value || ""}
                          placeholder="Например: Старший тренер"
                          data-testid="input-participant-position" 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                    control={adminForm.control}
                  name="bio"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Описание</FormLabel>
                      <FormControl>
                        <Textarea 
                          {...field} 
                          value={field.value || ""}
                          rows={3}
                          data-testid="input-participant-bio"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="flex justify-between pt-4 border-t">
                  {!isPublicForm && selectedParticipant && canDeleteParticipant(selectedParticipant) && (
                    <Button 
                      type="button" 
                      variant="destructive" 
                      onClick={() => handleDelete(selectedParticipant)}
                      data-testid="button-delete-participant"
                    >
                      <Trash2 className="h-4 w-4" />
                      Удалить
                    </Button>
                  )}
                  <div className="flex gap-2 ml-auto">
                    <Button 
                      type="button" 
                      variant="outline" 
                      onClick={() => {
                        setIsDialogOpen(false);
                        const url = new URL(window.location.href);
                        url.searchParams.delete('public');
                        url.searchParams.delete('roleId');
                        window.history.replaceState({}, '', url.toString());
                        setIsPublicForm(false);
                      }}
                      data-testid="button-cancel"
                    >
                      Отмена
                    </Button>
                    <Button 
                      type="submit" 
                      disabled={createMutation.isPending || updateMutation.isPending}
                      data-testid="button-save-participant"
                      onClick={() => console.log("[Participants] Кнопка «Сохранить» нажата")}
                    >
                      {isPublicForm 
                        ? (createMutation.isPending ? "Регистрация..." : "Зарегистрироваться")
                        : (createMutation.isPending || updateMutation.isPending ? "Сохранение..." : "Сохранить")
                      }
                    </Button>
                  </div>
                </div>
              </form>
            </Form>
            )}
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 flex-wrap">
            <CardTitle className="w-full sm:w-auto">Все пользователи ({filteredAndSortedOrganizationMembers.length})</CardTitle>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto flex-wrap">
              <Input
                placeholder="Поиск..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full sm:w-[250px]"
                data-testid="input-search-users"
              />
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-full sm:w-[180px]" data-testid="select-filter-role">
                  <SelectValue placeholder="Все роли" />
                </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Все роли</SelectItem>
                          {canView && <SelectItem value="Owner">Владелец</SelectItem>}
                          {canViewStaff && <SelectItem value="Admin">Администратор</SelectItem>}
                          {canViewStaff && <SelectItem value="Trainer">Тренер</SelectItem>}
                          {canViewStudents && <SelectItem value="Student">Ученик</SelectItem>}
                          {canViewParents && <SelectItem value="Parent">Родитель</SelectItem>}
                        </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map(i => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : isMobile ? (
            <div className="space-y-3">
              {filteredAndSortedOrganizationMembers.length === 0 ? (
                <div className="text-center text-muted-foreground py-8">
                  {participants.length === 0 ? "Нет пользователей" : "Ничего не найдено"}
                </div>
              ) : (
                filteredAndSortedOrganizationMembers.map((participant) => (
                  <Card key={participant.id} className="p-4" data-testid={`row-participant-${participant.id}`}>
                    <div className="flex items-start gap-3">
                      <Avatar className="h-10 w-10 flex-shrink-0">
                        <AvatarFallback className="text-xs">
                          {getInitials(participant.fullName)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/users/${participant.id}`} className="flex-1 min-w-0">
                            <span 
                              className="font-medium text-base cursor-pointer hover:underline block"
                              data-testid={`link-participant-name-${participant.id}`}
                            >
                              {participant.fullName}
                            </span>
                          </Link>
                          <div className="flex gap-2 flex-shrink-0">
                            {canEditParticipant(participant) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenDialog(participant)}
                                className="h-9 min-w-[44px]"
                                data-testid={`button-edit-${participant.id}`}
                              >
                                <UserIcon className="h-4 w-4" />
                              </Button>
                            )}
                            {canViewProfile(participant) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedParticipant(participant);
                                  setIsViewDialogOpen(true);
                                }}
                                className="h-9 min-w-[44px]"
                                data-testid={`button-view-${participant.id}`}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            )}
                            {canDeleteParticipant(participant) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleDelete(participant)}
                                className="h-9 min-w-[44px] text-destructive hover:text-destructive"
                                data-testid={`button-delete-${participant.id}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                        <Badge variant="secondary" className="text-xs">
                          {ROLE_LABELS[participant.role]}
                        </Badge>
                        {participant.email && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Mail className="h-4 w-4 flex-shrink-0" />
                            <span className="truncate">{participant.email}</span>
                          </div>
                        )}
                        {participant.phone && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Phone className="h-4 w-4 flex-shrink-0" />
                            <span>{participant.phone}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]"></TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        onClick={() => toggleSort("name")}
                        className="hover-elevate active-elevate-2"
                        data-testid="button-sort-name"
                      >
                        Имя
                        <ArrowUpDown className="ml-2 h-4 w-4" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        onClick={() => toggleSort("role")}
                        className="hover-elevate active-elevate-2"
                        data-testid="button-sort-role"
                      >
                        Роль
                        <ArrowUpDown className="ml-2 h-4 w-4" />
                      </Button>
                    </TableHead>
                    <TableHead className={cn("hidden lg:table-cell")}>Email</TableHead>
                    <TableHead className={cn("hidden xl:table-cell")}>Телефон</TableHead>
                    <TableHead className="w-[100px]">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAndSortedOrganizationMembers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                        {participants.length === 0 ? "Нет пользователей" : "Ничего не найдено"}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredAndSortedOrganizationMembers.map((participant) => (
                      <TableRow key={participant.id} data-testid={`row-participant-${participant.id}`}>
                        <TableCell>
                          <Avatar className="h-8 w-8">
                            <AvatarFallback className="text-xs">
                              {getInitials(participant.fullName)}
                            </AvatarFallback>
                          </Avatar>
                        </TableCell>
                        <TableCell>
                          <Link href={`/users/${participant.id}`}>
                            <span 
                              className="font-medium cursor-pointer hover:underline"
                              data-testid={`link-participant-name-${participant.id}`}
                            >
                              {participant.fullName}
                            </span>
                          </Link>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {ROLE_LABELS[participant.role]}
                          </Badge>
                        </TableCell>
                        <TableCell className={cn("text-sm text-muted-foreground hidden lg:table-cell")}>
                          {participant.email || "—"}
                        </TableCell>
                        <TableCell className={cn("text-sm text-muted-foreground hidden xl:table-cell")}>
                          {participant.phone || "—"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {canEditParticipant(participant) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleOpenDialog(participant)}
                                data-testid={`button-edit-${participant.id}`}
                              >
                                <UserIcon className="h-4 w-4" />
                              </Button>
                            )}
                            {canViewProfile(participant) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setSelectedParticipant(participant);
                                  setIsViewDialogOpen(true);
                                }}
                                data-testid={`button-view-${participant.id}`}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            )}
                            {canDeleteParticipant(participant) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(participant)}
                                data-testid={`button-delete-${participant.id}`}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Диалог просмотра профиля */}
      <Dialog open={isViewDialogOpen} onOpenChange={(open) => {
        setIsViewDialogOpen(open);
        if (!open) {
          setCopied(false);
        }
      }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Профиль пользователя</DialogTitle>
            <DialogDescription>
              {selectedParticipant?.fullName}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="flex items-center gap-3">
              <Avatar className="h-16 w-16">
                <AvatarImage src={selectedParticipant?.avatarUrl || undefined} />
                <AvatarFallback className="text-lg">
                  {selectedParticipant?.fullName?.slice(0, 2).toUpperCase() ?? ""}
                </AvatarFallback>
              </Avatar>
              <div>
                <h3 className="font-semibold text-lg">{selectedParticipant?.fullName}</h3>
                {selectedParticipant?.email && (
                  <p className="text-sm text-muted-foreground">Email: {selectedParticipant.email}</p>
                )}
                {selectedParticipant?.phone && (
                  <p className="text-sm text-muted-foreground">Телефон: {selectedParticipant.phone}</p>
                )}
                <Badge variant="default" className="mt-1">
                  {ROLE_LABELS[selectedParticipant?.role || ""] || selectedParticipant?.role || "—"}
                </Badge>
              </div>
            </div>

            {selectedParticipant?.bio && (
              <div className="space-y-2">
                <Label>Описание</Label>
                <p className="text-sm text-muted-foreground">{selectedParticipant.bio}</p>
              </div>
            )}

            {selectedParticipant?.position && (
              <div className="space-y-2">
                <Label>Должность</Label>
                <p className="text-sm text-muted-foreground">{selectedParticipant.position}</p>
              </div>
            )}

            <PermissionGate permission="participants.changePassword">
              <div className="space-y-2">
                <Label>Данные для входа</Label>
                <div 
                  className="text-sm space-y-2 p-3 rounded-lg border bg-muted/50 cursor-pointer hover:bg-muted transition-colors"
                  onClick={async () => {
                    if (!selectedParticipant) return;
                    
                    const defaultPassword = "UnigridDemo2026!"; // Дефолтный пароль из seed
                    const loginData = `ФИО: ${selectedParticipant.fullName || "—"}\nЛогин: ${selectedParticipant.login || "—"}\nПароль: ${defaultPassword}`;
                    
                    try {
                      await navigator.clipboard.writeText(loginData);
                      setCopied(true);
                      toast({ 
                        title: "Данные скопированы в буфер обмена",
                        description: "Данные для входа скопированы"
                      });
                      setTimeout(() => setCopied(false), 2000);
                    } catch (error) {
                      toast({
                        title: "Ошибка копирования",
                        description: "Не удалось скопировать данные",
                        variant: "destructive"
                      });
                    }
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">ФИО:</span>
                        <span className="font-medium">{selectedParticipant?.fullName || "—"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Логин:</span>
                        <span className="font-medium">{selectedParticipant?.login || "—"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Пароль:</span>
                        <span className="font-medium">UnigridDemo2026!</span>
                      </div>
                    </div>
                    <div className="ml-4">
                      {copied ? (
                        <Check className="h-4 w-4 text-green-600" />
                      ) : (
                        <Copy className="h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </PermissionGate>

            {selectedParticipant?.birthDate && (
              <div className="space-y-2">
                <Label>Дата рождения</Label>
                <div className="text-sm">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                    <span>{format(new Date(selectedParticipant.birthDate), "d MMMM yyyy", { locale: ru })}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Контакты</Label>
              <div className="text-sm space-y-2">
                {selectedParticipant?.phone && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Телефон:</span>
                    <a href={`tel:${selectedParticipant.phone}`} className="text-primary hover:underline">
                      {selectedParticipant.phone}
                    </a>
                  </div>
                )}
                {selectedParticipant?.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <a href={`mailto:${selectedParticipant.email}`} className="text-primary hover:underline">
                      {selectedParticipant.email}
                    </a>
                  </div>
                )}
                {selectedParticipant?.telegram && (
                  <div className="flex items-center gap-2">
                    <SiTelegram className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`https://t.me/${selectedParticipant.telegram}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      @{selectedParticipant.telegram}
                    </a>
                  </div>
                )}
              </div>
            </div>

            {selectedParticipant?.role === "Student" && selectedParticipant?.parent && (
              <div className="space-y-2">
                <Label>Контакты родителя</Label>
                <div className="text-sm space-y-2">
                  {selectedParticipant.parent.phone && (
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Телефон:</span>
                      <a href={`tel:${selectedParticipant.parent.phone}`} className="text-primary hover:underline">
                        {selectedParticipant.parent.phone}
                      </a>
                    </div>
                  )}
                  {selectedParticipant.parent.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <a href={`mailto:${selectedParticipant.parent.email}`} className="text-primary hover:underline">
                        {selectedParticipant.parent.email}
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsViewDialogOpen(false)}>
              Закрыть
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Диалог подтверждения удаления */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle>Удалить пользователя?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="mt-1">
              Вы уверены, что хотите удалить пользователя{" "}
              <span className="font-semibold text-foreground">
                {participantToDelete?.fullName || ""}
              </span>
              ? Это действие нельзя отменить. Пользователь будет удален безвозвратно.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setParticipantToDelete(null)}>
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
    </div>
  );
}
