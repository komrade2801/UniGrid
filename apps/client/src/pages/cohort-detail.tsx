import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRoute, Link, useLocation } from "wouter";
import { 
  ArrowLeft, 
  Users, 
  MapPin, 
  DollarSign, 
  Calendar, 
  Clock, 
  UserPlus, 
  X, 
  Dumbbell,
  Search,
  Eye,
  Trash2,
  ArrowUpDown,
  Mail,
  Copy,
  Check,
  FileText,
  Plus
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { ru } from "date-fns/locale";
import { SiTelegram } from "react-icons/si";
import { useNavigateBack } from "@/hooks/use-navigate-back";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { PermissionGate } from "@/components/permission-gate";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePermissions } from "@/hooks/use-permissions";
import type { ParticipantGroup } from "@shared/schema";

const ROLE_LABELS: Record<string, string> = {
  Owner: "Владелец",
  Admin: "Администратор",
  Trainer: "Тренер",
  Student: "Ученик",
  Parent: "Родитель",
};
import { 
  useCohortQuery, 
  useCohortMembersQuery,
  useRemoveCohortMemberMutation,
  useAvailableMembersQuery,
  useAddCohortMembersMutation,
} from "@/hooks/use-cohorts";
import { useAssignmentsQuery } from "@/hooks/use-assignments";
import { useActivitiesQuery } from "@/hooks/use-activities";
import { useEventsQuery } from "@/hooks/use-events";
import { CreateEventDialog } from "@/components/create-event-dialog";
import { CreateActivityDialog } from "@/components/create-activity-dialog";
import type { Activity, Event } from "@shared/schema";


export default function CohortDetail() {
  const [match, params] = useRoute("/cohorts/:id");
  const cohortId = params?.id || "";
  
  const [membersDialogOpen, setMembersDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"students" | "staff" | "all">("all");
  const [currentMembersRoleFilter, setCurrentMembersRoleFilter] = useState<"students" | "staff" | "all">("all");
  const [currentMembersSearchQuery, setCurrentMembersSearchQuery] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  
  // Состояния для фильтрации и сортировки участников
  const [membersSearchQuery, setMembersSearchQuery] = useState("");
  const [membersRoleFilter, setMembersRoleFilter] = useState<string>("all");
  const [sortColumn, setSortColumn] = useState<"name" | "role">("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  
  // Состояния для диалога просмотра профиля
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  
  // Состояния для вкладок
  const [activeTab, setActiveTab] = useState<"main" | "activities" | "events">("main");
  const [isCreateActivityDialogOpen, setIsCreateActivityDialogOpen] = useState(false);
  const [isCreateEventDialogOpen, setIsCreateEventDialogOpen] = useState(false);
  const [preSelectedCohortId, setPreSelectedCohortId] = useState<string | null>(null);
  
  const permissions = usePermissions();
  const queryClient = useQueryClient();
  
  const { toast } = useToast();
  const goBack = useNavigateBack("/cohorts");
  const isMobile = useIsMobile();
  const [, setLocation] = useLocation();

  const { data: cohort, isLoading: cohortLoading } = useCohortQuery(cohortId);
  const { data: members = [], isLoading: membersLoading } = useCohortMembersQuery(cohortId);
  const { data: assignments = [] } = useAssignmentsQuery({ participantGroupId: cohortId });
  
  const addMembersMutation = useAddCohortMembersMutation();
  const removeMemberMutation = useRemoveCohortMemberMutation();
  
  const { data: availableMembers = [], isLoading: availableMembersLoading } = useAvailableMembersQuery(
    cohortId,
    searchQuery,
    roleFilter
  );

  // Запросы для тренировок и событий
  const { data: allActivities = [] } = useActivitiesQuery();
  const { data: cohortEvents = [], isLoading: eventsLoading } = useEventsQuery({
    participantGroupId: cohortId
  });

  // Получаем тренировки, к которым привязана группа
  const cohortActivities = useMemo(() => {
    return allActivities.filter((activity: Activity) => {
      return assignments.some((assignment: any) => 
        assignment.activityId === activity.id && 
        assignment.participantGroupId === cohortId
      );
    });
  }, [allActivities, assignments, cohortId]);

  // Фильтрация и сортировка участников
  const filteredAndSortedMembers = useMemo(() => {
    let filtered = [...members];

    // Фильтр по роли
    if (membersRoleFilter !== "all") {
      filtered = filtered.filter((m: any) => m.role === membersRoleFilter);
    }

    // Поиск
    if (membersSearchQuery) {
      const query = membersSearchQuery.toLowerCase();
      filtered = filtered.filter((m: any) => 
        m.fullName?.toLowerCase().includes(query) ||
        (m.email?.toLowerCase() || '').includes(query) ||
        (m.phone?.toLowerCase() || '').includes(query)
      );
    }

    // Сортировка
    const sorted = [...filtered].sort((a: any, b: any) => {
      let aValue = sortColumn === "name" 
        ? (a.fullName || "") 
        : (ROLE_LABELS[a.role] || a.role || "");
      let bValue = sortColumn === "name" 
        ? (b.fullName || "") 
        : (ROLE_LABELS[b.role] || b.role || "");
      
      if (sortDirection === "asc") {
        return aValue.localeCompare(bValue, 'ru');
      } else {
        return bValue.localeCompare(aValue, 'ru');
      }
    });

    return sorted;
  }, [members, membersRoleFilter, membersSearchQuery, sortColumn, sortDirection]);

  // Получаем уникальные роли из участников
  const availableRoles = useMemo(() => {
    const roles = new Set<string>();
    members.forEach((m: any) => {
      if (m.role) roles.add(m.role);
    });
    return Array.from(roles);
  }, [members]);

  // Фильтрация текущих участников для диалога
  const filteredCurrentMembers = useMemo(() => {
    let filtered = [...members];

    // Фильтр по роли (students/staff)
    if (currentMembersRoleFilter === "students") {
      filtered = filtered.filter((m: any) => 
        m.role === "Student" || m.role === "Parent"
      );
    } else if (currentMembersRoleFilter === "staff") {
      filtered = filtered.filter((m: any) => 
        m.role === "Owner" || m.role === "Admin" || m.role === "Trainer"
      );
    }

    // Поиск
    if (currentMembersSearchQuery) {
      const query = currentMembersSearchQuery.toLowerCase();
      filtered = filtered.filter((m: any) => 
        m.fullName?.toLowerCase().includes(query) ||
        (m.email?.toLowerCase() || '').includes(query)
      );
    }

    return filtered;
  }, [members, currentMembersRoleFilter, currentMembersSearchQuery]);

  const toggleSort = (column: "name" | "role") => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const handleViewMember = (member: any) => {
    // Открываем диалог просмотра профиля
    setSelectedMember(member);
    setIsViewDialogOpen(true);
  };

  // Обработчик создания тренировки с предзаполненной когортой
  const handleCreateActivity = () => {
    setPreSelectedCohortId(cohortId);
    setIsCreateActivityDialogOpen(true);
  };

  // Обработчик создания события с предзаполненной когортой
  const handleCreateEvent = () => {
    setPreSelectedCohortId(cohortId);
    setIsCreateEventDialogOpen(true);
  };

  if (cohortLoading || !cohort) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-muted-foreground">Загрузка...</div>
      </div>
    );
  }



  return (
    <div className="h-full overflow-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={goBack}
          data-testid="button-back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold" data-testid="text-cohort-title">{cohort.name}</h1>
            <Badge variant="outline">
              {cohort.type === "staff" ? "персонал" : cohort.type === "students" ? "учебная" : cohort.type === "mixed" ? "смешанная" : cohort.type}
            </Badge>
          </div>
          {cohort.description && (
            <p className="text-muted-foreground mt-1">{cohort.description}</p>
          )}
        </div>
        <Badge
          variant={!cohort.isArchived ? "default" : "secondary"}
          data-testid="badge-cohort-status"
        >
          {!cohort.isArchived ? "Активна" : "Архив"}
        </Badge>
      </div>

      {/* Вкладки навигации */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "main" | "activities" | "events")}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="main">Основное</TabsTrigger>
          <TabsTrigger value="activities">
            Тренировки {cohortActivities.length > 0 && `(${cohortActivities.length})`}
          </TabsTrigger>
          <TabsTrigger value="events">
            События {cohortEvents.length > 0 && `(${cohortEvents.length})`}
          </TabsTrigger>
        </TabsList>

        {/* Вкладка "Основное" */}
        <TabsContent value="main" className="space-y-6 mt-6">
          {/* Основная информация */}
          <Card>
          <CardHeader>
            <CardTitle>Информация</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {cohort.description && (
              <div className="flex items-start gap-3">
                <FileText className="h-5 w-5 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">Описание</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {cohort.description}
                  </p>
                </div>
              </div>
            )}
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">Участники</p>
                <p className="text-sm text-muted-foreground" data-testid="text-capacity">
                  {members.length} участников
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Dumbbell className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-sm font-medium">Тренировки</p>
                {assignments.length > 0 ? (
                  <div className="flex flex-col gap-2 mt-1">
                    {assignments.map((assignment: any) => (
                      <div key={assignment.id} className="flex flex-col">
                        <Link 
                          href={`/activities/${assignment.activityId}`}
                          className="text-sm text-primary hover:underline font-medium"
                        >
                          {assignment.activityName || "Без названия"}
                        </Link>
                        {assignment.locationName && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3" />
                            <span>{assignment.locationName}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Нет назначенных тренировок
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Список участников */}
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 flex-wrap">
              <div>
                <CardTitle>Участники ({filteredAndSortedMembers.length})</CardTitle>
                <CardDescription>Список участников группы</CardDescription>
              </div>
              <PermissionGate permission="groups.edit">
                <Button 
                  size="sm" 
                  variant="outline"
                  onClick={() => {
                    setMembersDialogOpen(true);
                    setSelectedMemberIds([]);
                    setSearchQuery("");
                    setRoleFilter("all");
                    setCurrentMembersSearchQuery("");
                    setCurrentMembersRoleFilter("all");
                  }}
                >
                  <UserPlus className="h-4 w-4 mr-2" />
                  Управление участниками
                </Button>
              </PermissionGate>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto flex-wrap mt-4">
              <Input
                placeholder="Поиск..."
                value={membersSearchQuery}
                onChange={(e) => setMembersSearchQuery(e.target.value)}
                className="w-full sm:w-[250px]"
                data-testid="input-search-members"
              />
              <Select value={membersRoleFilter} onValueChange={setMembersRoleFilter}>
                <SelectTrigger className="w-full sm:w-[180px]" data-testid="select-filter-role">
                  <SelectValue placeholder="Все роли" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все роли</SelectItem>
                  {availableRoles.map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_LABELS[role] || role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {members.length > 0 ? (
              <div className="max-h-[450px] overflow-y-auto">
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[50px]"></TableHead>
                        <TableHead>
                          <Button
                            variant="ghost"
                            onClick={() => toggleSort("name")}
                            className="hover-elevate active-elevate-2 h-auto p-0 font-semibold"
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
                            className="hover-elevate active-elevate-2 h-auto p-0 font-semibold"
                            data-testid="button-sort-role"
                          >
                            Роль
                            <ArrowUpDown className="ml-2 h-4 w-4" />
                          </Button>
                        </TableHead>
                        <TableHead className={cn("text-sm text-muted-foreground", isMobile && "hidden")}>
                          Email
                        </TableHead>
                        <TableHead className={cn("text-sm text-muted-foreground", isMobile && "hidden")}>
                          Телефон
                        </TableHead>
                        <TableHead className="w-[100px]">Действия</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAndSortedMembers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                            {members.length === 0 ? "Нет участников" : "Ничего не найдено"}
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredAndSortedMembers.map((member: any) => (
                          <TableRow key={member.id} data-testid={`member-row-${member.id}`}>
                            <TableCell>
                              <Avatar className="h-8 w-8">
                                <AvatarImage src={member.avatarUrl} />
                                <AvatarFallback className="text-xs">
                                  {member.fullName?.slice(0, 2).toUpperCase() || "??"}
                                </AvatarFallback>
                              </Avatar>
                            </TableCell>
                            <TableCell>
                              <Link href={`/users/${member.id}`}>
                                <span 
                                  className="font-medium cursor-pointer hover:underline"
                                  data-testid={`link-member-name-${member.id}`}
                                >
                                  {member.fullName || "Без имени"}
                                </span>
                              </Link>
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary">
                                {ROLE_LABELS[member.role] || member.role || "—"}
                              </Badge>
                            </TableCell>
                            <TableCell className={cn("text-sm text-muted-foreground", isMobile && "hidden")}>
                              {member.email || "—"}
                            </TableCell>
                            <TableCell className={cn("text-sm text-muted-foreground", isMobile && "hidden")}>
                              {member.phone || "—"}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleViewMember(member)}
                                  data-testid={`button-view-${member.id}`}
                                  className="h-8 w-8"
                                >
                                  <Eye className="h-4 w-4" />
                                </Button>
                                <PermissionGate permission="groups.edit">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => {
                                      removeMemberMutation.mutate(
                                        { cohortId, memberId: member.id },
                                        {
                                          onSuccess: () => {
                                            toast({ title: "Участник удален из группы" });
                                          },
                                          onError: (error) => {
                                            toast({
                                              title: "Ошибка удаления",
                                              description: error.message,
                                              variant: "destructive",
                                            });
                                          },
                                        }
                                      );
                                    }}
                                    disabled={removeMemberMutation.isPending}
                                    data-testid={`button-delete-${member.id}`}
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </PermissionGate>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">В группе пока нет участников</p>
            )}
          </CardContent>
        </Card>
        </TabsContent>

        {/* Вкладка "Тренировки" */}
        <TabsContent value="activities" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Тренировки</CardTitle>
                  <CardDescription>
                    Тренировки, к которым привязана эта группа
                  </CardDescription>
                </div>
                <PermissionGate permission="schedule.create">
                  <Button onClick={handleCreateActivity}>
                    <Plus className="h-4 w-4 mr-2" />
                    Создать тренировку
                  </Button>
                </PermissionGate>
              </div>
            </CardHeader>
            <CardContent>
              {cohortActivities.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  Нет привязанных тренировок
                </p>
              ) : (
                <div className="space-y-2">
                  {cohortActivities.map((activity: Activity) => (
                    <div
                      key={activity.id}
                      className="flex items-center justify-between p-4 border rounded-lg hover-elevate cursor-pointer"
                      onClick={() => setLocation(`/activities/${activity.id}`)}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="h-10 w-1 rounded-full"
                          style={{ 
                            backgroundColor: (activity.materials as any)?.color || "#6366f1" 
                          }}
                        />
                        <div>
                          <p className="font-medium">{activity.name}</p>
                          {(activity.materials as any)?.description && (
                            <p className="text-sm text-muted-foreground">
                              {(activity.materials as any).description}
                            </p>
                          )}
                        </div>
                      </div>
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/activities/${activity.id}`}>
                          Открыть
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Вкладка "События" */}
        <TabsContent value="events" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>События</CardTitle>
                  <CardDescription>
                    События для этой группы
                  </CardDescription>
                </div>
                <PermissionGate permission="schedule.create">
                  <Button onClick={handleCreateEvent}>
                    <Plus className="h-4 w-4 mr-2" />
                    Создать событие
                  </Button>
                </PermissionGate>
              </div>
            </CardHeader>
            <CardContent>
              {eventsLoading ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  Загрузка...
                </p>
              ) : cohortEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  Нет событий для этой группы
                </p>
              ) : (
                <div className="space-y-2">
                  {cohortEvents.map((event: Event) => {
                    const startTime = typeof event.startTime === 'string' 
                      ? parseISO(event.startTime) 
                      : event.startTime;
                    const endTime = event.endTime 
                      ? (typeof event.endTime === 'string' ? parseISO(event.endTime) : event.endTime)
                      : null;
                    
                    return (
                      <div
                        key={event.id}
                        className="flex items-center justify-between p-4 border rounded-lg hover-elevate cursor-pointer"
                        onClick={() => setLocation(`/events/${event.id}`)}
                      >
                        <div className="flex items-center gap-3">
                          <Calendar className="h-5 w-5 text-muted-foreground" />
                          <div>
                            <p className="font-medium">{event.title}</p>
                            <p className="text-sm text-muted-foreground">
                              {format(startTime, "d MMMM yyyy, HH:mm", { locale: ru })}
                              {endTime && ` - ${format(endTime, "HH:mm")}`}
                            </p>
                          </div>
                        </div>
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/events/${event.id}`}>
                            Открыть
                          </Link>
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Диалог создания тренировки с предзаполненной когортой */}
      <CreateActivityDialog
        open={isCreateActivityDialogOpen}
        onOpenChange={(open) => {
          setIsCreateActivityDialogOpen(open);
          if (!open) {
            setPreSelectedCohortId(null);
          }
        }}
        preSelectedCohortId={preSelectedCohortId}
        onSuccess={() => {
          // Инвалидируем запросы для обновления списка тренировок
          queryClient.invalidateQueries({ queryKey: ["assignments"] });
          queryClient.invalidateQueries({ queryKey: ["activities"] });
        }}
      />

      {/* Диалог создания события с предзаполненной когортой */}
      <CreateEventDialog
        open={isCreateEventDialogOpen}
        onOpenChange={(open) => {
          setIsCreateEventDialogOpen(open);
          if (!open) {
            setPreSelectedCohortId(null);
          }
        }}
        selectedDate={null}
        preSelectedCohortIds={preSelectedCohortId ? [preSelectedCohortId] : []}
      />

      {/* Диалог управления участниками */}
      <Dialog open={membersDialogOpen} onOpenChange={setMembersDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>
              Управление участниками: {cohort?.name}
            </DialogTitle>
            <DialogDescription>
              Добавьте или удалите участников из учебной группы
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 overflow-hidden flex flex-col gap-4">
            <Tabs defaultValue="current" className="flex-1 flex flex-col overflow-hidden">
              <TabsList>
                <TabsTrigger value="current">Текущие участники ({members.length})</TabsTrigger>
                <TabsTrigger value="add">Добавить участников</TabsTrigger>
              </TabsList>

              <TabsContent value="current" className="flex-1 flex flex-col overflow-hidden px-1">
                <div className="space-y-4 flex-1 flex flex-col overflow-hidden">
                  {/* Фильтры и поиск */}
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="flex-1 relative p-1">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                        <Input
                          placeholder="Поиск по имени или email..."
                          value={currentMembersSearchQuery}
                          onChange={(e) => setCurrentMembersSearchQuery(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                      <Tabs value={currentMembersRoleFilter} onValueChange={(v) => setCurrentMembersRoleFilter(v as "students" | "staff" | "all")}>
                        <TabsList>
                          <TabsTrigger value="all">Все</TabsTrigger>
                          <TabsTrigger value="students">Ученики</TabsTrigger>
                          <TabsTrigger value="staff">Персонал</TabsTrigger>
                        </TabsList>
                      </Tabs>
                    </div>
                  </div>

                  {/* Список участников */}
                  <div className="flex-1 overflow-auto">
                    {filteredCurrentMembers.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        {members.length === 0 
                          ? "В группе пока нет участников"
                          : "Участники не найдены"}
                      </p>
                    ) : (
                      <div className="grid gap-2">
                        {filteredCurrentMembers.map((member: any) => (
                        <div
                          key={member.id}
                          className="flex items-center justify-between p-3 rounded-lg border"
                        >
                          <div className="flex items-center gap-3">
                            <Avatar className="h-10 w-10">
                              <AvatarImage src={member.avatarUrl} />
                              <AvatarFallback>
                                {member.fullName?.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="font-medium">{member.fullName}</p>
                              <p className="text-sm text-muted-foreground">{member.email}</p>
                            </div>
                          </div>
                          <PermissionGate permission="groups.edit">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                removeMemberMutation.mutate(
                                  { cohortId, memberId: member.id },
                                  {
                                    onSuccess: () => {
                                      toast({ title: "Участник удален из группы" });
                                    },
                                    onError: (error) => {
                                      toast({
                                        title: "Ошибка удаления",
                                        description: error.message,
                                        variant: "destructive",
                                      });
                                    },
                                  }
                                );
                              }}
                              disabled={removeMemberMutation.isPending}
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </PermissionGate>
                        </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="add" className="flex-1 flex flex-col overflow-hidden px-1">
                <div className="space-y-4 flex-1 flex flex-col overflow-hidden">
                  {/* Фильтры и поиск */}
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="flex-1 relative p-1">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                        <Input
                          placeholder="Поиск по имени или email..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                      <Tabs value={roleFilter} onValueChange={(v) => setRoleFilter(v as "students" | "staff" | "all")}>
                        <TabsList>
                          <TabsTrigger value="all">Все</TabsTrigger>
                          <TabsTrigger value="students">Ученики</TabsTrigger>
                          <TabsTrigger value="staff">Персонал</TabsTrigger>
                        </TabsList>
                      </Tabs>
                    </div>
                  </div>

                  {/* Выбранные участники (chips) */}
                  {selectedMemberIds.length > 0 && (
                    <div className="flex flex-wrap gap-2 p-2 border rounded-lg bg-muted/50">
                      {selectedMemberIds.map((memberId) => {
                        const member = availableMembers.find((m: any) => m.id === memberId);
                        if (!member) return null;
                        return (
                          <Badge
                            key={memberId}
                            variant="secondary"
                            className="flex items-center gap-1 pr-1"
                          >
                            {member.fullName}
                            <button
                              onClick={() => setSelectedMemberIds(prev => prev.filter(id => id !== memberId))}
                              className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        );
                      })}
                    </div>
                  )}

                  {/* Список доступных участников */}
                  <div className="flex-1 overflow-auto border rounded-lg">
                    {availableMembersLoading ? (
                      <div className="p-8 text-center text-muted-foreground">
                        Загрузка...
                      </div>
                    ) : availableMembers.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground">
                        {searchQuery ? "Участники не найдены" : "Нет доступных участников для добавления"}
                      </div>
                    ) : (
                      <div className="divide-y">
                        {availableMembers.map((member: any) => {
                          const isSelected = selectedMemberIds.includes(member.id);
                          const isInCohort = members.some((m: any) => m.id === member.id);
                          
                          return (
                            <div
                              key={member.id}
                              className={cn(
                                "flex items-center justify-between p-3 hover:bg-muted/50 cursor-pointer",
                                isSelected && "bg-primary/10"
                              )}
                              onClick={() => !isInCohort && setSelectedMemberIds(prev => 
                                prev.includes(member.id)
                                  ? prev.filter(id => id !== member.id)
                                  : [...prev, member.id]
                              )}
                            >
                              <div className="flex items-center gap-3">
                                <Avatar className="h-10 w-10">
                                  <AvatarImage src={member.avatarUrl} />
                                  <AvatarFallback>
                                    {member.fullName?.slice(0, 2).toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                                <div>
                                  <p className="font-medium">{member.fullName}</p>
                                  <p className="text-sm text-muted-foreground">{member.email}</p>
                                  {member.roleName && (
                                    <Badge variant="outline" className="mt-1 text-xs">
                                      {member.roleName}
                                    </Badge>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {isInCohort && (
                                  <Badge variant="secondary" className="text-xs">
                                    Уже в группе
                                  </Badge>
                                )}
                                {!isInCohort && (
                                  <Checkbox
                                    checked={isSelected}
                                    onCheckedChange={() => setSelectedMemberIds(prev => 
                                      prev.includes(member.id)
                                        ? prev.filter(id => id !== member.id)
                                        : [...prev, member.id]
                                    )}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setMembersDialogOpen(false);
                setSelectedMemberIds([]);
                setSearchQuery("");
                setRoleFilter("all");
                setCurrentMembersSearchQuery("");
                setCurrentMembersRoleFilter("all");
              }}
            >
              Закрыть
            </Button>
            {selectedMemberIds.length > 0 && (
              <Button
                onClick={() => {
                  addMembersMutation.mutate(
                    { cohortId, memberIds: selectedMemberIds },
                    {
                      onSuccess: () => {
                        toast({ title: `Добавлено участников: ${selectedMemberIds.length}` });
                        setSelectedMemberIds([]);
                        setSearchQuery("");
                      },
                      onError: (error) => {
                        toast({
                          title: "Ошибка добавления",
                          description: error.message,
                          variant: "destructive",
                        });
                      },
                    }
                  );
                }}
                disabled={addMembersMutation.isPending}
              >
                {addMembersMutation.isPending
                  ? "Добавление..."
                  : `Добавить (${selectedMemberIds.length})`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Диалог просмотра профиля участника */}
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
              {selectedMember?.fullName}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="flex items-center gap-3">
              <Avatar className="h-16 w-16">
                <AvatarImage src={selectedMember?.avatarUrl} />
                <AvatarFallback className="text-lg">
                  {selectedMember?.fullName?.slice(0, 2).toUpperCase() ?? ""}
                </AvatarFallback>
              </Avatar>
              <div>
                <h3 className="font-semibold text-lg">{selectedMember?.fullName}</h3>
                {selectedMember?.email && (
                  <p className="text-sm text-muted-foreground">Email: {selectedMember.email}</p>
                )}
                {selectedMember?.phone && (
                  <p className="text-sm text-muted-foreground">Телефон: {selectedMember.phone}</p>
                )}
                <Badge variant="default" className="mt-1">
                  {ROLE_LABELS[selectedMember?.role || ""] || selectedMember?.role || "—"}
                </Badge>
              </div>
            </div>

            <PermissionGate permission="participants.changePassword">
              <div className="space-y-2">
                <Label>Данные для входа</Label>
                <div 
                  className="text-sm space-y-2 p-3 rounded-lg border bg-muted/50 cursor-pointer hover:bg-muted transition-colors"
                  onClick={async () => {
                    if (!selectedMember) return;
                    
                    const defaultPassword = "UnigridDemo2026!"; // Дефолтный пароль из seed
                    const loginData = `ФИО: ${selectedMember.fullName || "—"}\nЛогин: ${selectedMember.login || "—"}\nПароль: ${defaultPassword}`;
                    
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
                        <span className="font-medium">{selectedMember?.fullName || "—"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Логин:</span>
                        <span className="font-medium">{selectedMember?.login || "—"}</span>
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

            {selectedMember?.birthDate && (
              <div className="space-y-2">
                <Label>Дата рождения</Label>
                <div className="text-sm">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>{format(new Date(selectedMember.birthDate), "d MMMM yyyy", { locale: ru })}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Контакты</Label>
              <div className="text-sm space-y-2">
                {selectedMember?.phone && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Телефон:</span>
                    <a href={`tel:${selectedMember.phone}`} className="text-primary hover:underline">
                      {selectedMember.phone}
                    </a>
                  </div>
                )}
                {selectedMember?.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <a href={`mailto:${selectedMember.email}`} className="text-primary hover:underline">
                      {selectedMember.email}
                    </a>
                  </div>
                )}
              </div>
            </div>

            {selectedMember?.role === "Student" && selectedMember?.parent && (
              <div className="space-y-2">
                <Label>Контакты родителя</Label>
                <div className="text-sm space-y-2">
                  {selectedMember.parent.phone && (
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Телефон:</span>
                      <a href={`tel:${selectedMember.parent.phone}`} className="text-primary hover:underline">
                        {selectedMember.parent.phone}
                      </a>
                    </div>
                  )}
                  {selectedMember.parent.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <a href={`mailto:${selectedMember.parent.email}`} className="text-primary hover:underline">
                        {selectedMember.parent.email}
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
    </div>
  );
}
