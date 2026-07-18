import { useState, useMemo } from "react";
import { useMutation, useQuery, useQueries } from "@tanstack/react-query";
import { Search, X, Users, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAssignmentsQuery, useCreateAssignmentMutation, useDeleteAssignmentMutation } from "@/hooks/use-assignments";
import { useCohortsQuery } from "@/hooks/use-cohorts";
import { useQuery as useReactQuery } from "@tanstack/react-query";
import type { ActivityItem } from "@/hooks/use-activities";
import type { ParticipantResponse } from "@/lib/api-participants";
import { getParticipants } from "@/lib/api-participants";

interface ActivityParticipantsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activity: ActivityItem | null;
  onUpdate?: () => void;
}

export function ActivityParticipantsDialog({
  open,
  onOpenChange,
  activity,
  onUpdate,
}: ActivityParticipantsDialogProps) {
  const { toast } = useToast();
  const activityId = activity?.id;

  // State для участников
  const [participantsSearchQuery, setParticipantsSearchQuery] = useState("");
  const [participantsRoleFilter, setParticipantsRoleFilter] = useState<"students" | "staff" | "all">("all");
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([]);

  // State для групп
  const [cohortsSearchQuery, setCohortsSearchQuery] = useState("");
  const [selectedCohortIds, setSelectedCohortIds] = useState<string[]>([]);

  // Загружаем назначения
  const { data: assignments = [] } = useAssignmentsQuery({ activityId: activityId || "" });
  
  // Загружаем группы
  const { data: allCohorts = [] } = useCohortsQuery();
  
  // Загружаем всех участников
  const { data: allParticipants = [], isLoading: participantsLoading } = useReactQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: getParticipants,
    enabled: open,
  });

  const createAssignmentMutation = useCreateAssignmentMutation();
  const deleteAssignmentMutation = useDeleteAssignmentMutation();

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

  // Получаем назначенные группы
  const assignedCohortIds = useMemo(() => {
    return assignments
      .filter((a: any) => a.participantGroupId)
      .map((a: any) => a.participantGroupId);
  }, [assignments]);

  const assignedCohorts = useMemo(() => {
    return allCohorts.filter((c) => assignedCohortIds.includes(c.id));
  }, [allCohorts, assignedCohortIds]);

  // Получаем напрямую назначенных участников
  const directMemberIds = useMemo(() => {
    return assignments
      .filter((a: any) => a.memberId)
      .map((a: any) => a.memberId);
  }, [assignments]);

  const directMembers = useMemo(() => {
    return allParticipants.filter((p: ParticipantResponse) => directMemberIds.includes(p.id));
  }, [allParticipants, directMemberIds]);

  // Загружаем участников из групп
  const cohortMembersQueries = useQueries({
    queries: assignedCohortIds.map((cohortId) => ({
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
      enabled: open && !!cohortId,
    })),
  });

  const membersFromCohorts = useMemo(() => {
    const allMembers: Array<{ id: string; userId: string; fullName: string; email: string | null; cohortId: string; participant?: ParticipantResponse; cohortName: string }> = [];
    
    cohortMembersQueries.forEach((query, index) => {
      if (query.data && Array.isArray(query.data)) {
        const cohortId = assignedCohortIds[index];
        const cohort = assignedCohorts.find((c) => c.id === cohortId);
        
        query.data.forEach((member: { id: string; userId: string; fullName: string; email: string | null }) => {
          const participant = allParticipants.find((p: ParticipantResponse) => p.id === member.id);
          allMembers.push({
            ...member,
            cohortId,
            participant,
            cohortName: cohort?.name || "",
          });
        });
      }
    });
    
    return allMembers;
  }, [cohortMembersQueries, allParticipants, assignedCohorts, assignedCohortIds]);

  // Фильтруем участников для добавления
  const availableParticipants = useMemo(() => {
    const allSelectedIds = [...directMemberIds, ...membersFromCohorts.map((m: any) => m.id)];
    return allParticipants.filter((p: ParticipantResponse) => {
      // Исключаем уже назначенных
      if (allSelectedIds.includes(p.id)) return false;
      
      // Фильтр по поиску
      if (participantsSearchQuery) {
        const query = participantsSearchQuery.toLowerCase();
        const matchesSearch = (p.fullName?.toLowerCase().includes(query) || 
                              p.email?.toLowerCase().includes(query));
        if (!matchesSearch) return false;
      }
      
      // Фильтр по роли
      if (participantsRoleFilter !== "all") {
        const roleName = typeof p.role === 'string' ? p.role : "";
        if (participantsRoleFilter === "students" && roleName !== "Student") return false;
        if (participantsRoleFilter === "staff" && roleName === "Student") return false;
      }
      
      return true;
    });
  }, [allParticipants, directMemberIds, membersFromCohorts, participantsSearchQuery, participantsRoleFilter]);

  // Фильтруем группы для добавления
  const availableCohorts = useMemo(() => {
    return allCohorts.filter((c) => {
      if (c.isArchived) return false;
      if (assignedCohortIds.includes(c.id)) return false;
      if (cohortsSearchQuery) {
        const query = cohortsSearchQuery.toLowerCase();
        return c.name.toLowerCase().includes(query);
      }
      return true;
    });
  }, [allCohorts, assignedCohortIds, cohortsSearchQuery]);

  // Фильтруем текущих участников
  const filteredDirectMembers = useMemo(() => {
    return directMembers.filter((p: ParticipantResponse) => {
      // Фильтр по поиску
      if (participantsSearchQuery) {
        const query = participantsSearchQuery.toLowerCase();
        const matchesSearch = (p.fullName?.toLowerCase().includes(query) || 
                              p.email?.toLowerCase().includes(query));
        if (!matchesSearch) return false;
      }
      
      // Фильтр по роли
      if (participantsRoleFilter !== "all") {
        const roleName = typeof p.role === 'string' ? p.role : "";
        if (participantsRoleFilter === "students" && roleName !== "Student") return false;
        if (participantsRoleFilter === "staff" && roleName === "Student") return false;
      }
      
      return true;
    });
  }, [directMembers, participantsSearchQuery, participantsRoleFilter]);

  const filteredMembersFromCohorts = useMemo(() => {
    return membersFromCohorts.filter((m: any) => {
      // Фильтр по поиску
      if (participantsSearchQuery) {
        const query = participantsSearchQuery.toLowerCase();
        const matchesSearch = (m.fullName?.toLowerCase().includes(query) || 
                              m.email?.toLowerCase().includes(query));
        if (!matchesSearch) return false;
      }
      
      // Фильтр по роли
      if (participantsRoleFilter !== "all") {
        const participant = m.participant;
        if (!participant) return false;
        const roleName = typeof participant.role === 'string' ? participant.role : "";
        if (participantsRoleFilter === "students" && roleName !== "Student") return false;
        if (participantsRoleFilter === "staff" && roleName === "Student") return false;
      }
      
      return true;
    });
  }, [membersFromCohorts, participantsSearchQuery, participantsRoleFilter]);

  const handleToggleParticipant = (participantId: string) => {
    setSelectedParticipantIds(prev => 
      prev.includes(participantId)
        ? prev.filter(id => id !== participantId)
        : [...prev, participantId]
    );
  };

  const handleToggleCohort = (cohortId: string) => {
    setSelectedCohortIds(prev => 
      prev.includes(cohortId)
        ? prev.filter(id => id !== cohortId)
        : [...prev, cohortId]
    );
  };

  const handleAddParticipants = async () => {
    if (!activityId || selectedParticipantIds.length === 0) return;

    try {
      const promises = selectedParticipantIds.map((memberId) =>
        createAssignmentMutation.mutateAsync({
          activityId,
          memberId,
        })
      );
      
      await Promise.allSettled(promises);
      
      toast({ title: `Добавлено участников: ${selectedParticipantIds.length}` });
      setSelectedParticipantIds([]);
      setParticipantsSearchQuery("");
      onUpdate?.();
    } catch (error: any) {
      toast({
        title: "Ошибка добавления",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleAddCohorts = async () => {
    if (!activityId || selectedCohortIds.length === 0) return;

    try {
      const promises = selectedCohortIds.map((cohortId) =>
        createAssignmentMutation.mutateAsync({
          activityId,
          participantGroupId: cohortId,
        })
      );
      
      await Promise.allSettled(promises);
      
      toast({ title: `Добавлено групп: ${selectedCohortIds.length}` });
      setSelectedCohortIds([]);
      setCohortsSearchQuery("");
      onUpdate?.();
    } catch (error: any) {
      toast({
        title: "Ошибка добавления",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleRemoveParticipant = async (assignmentId: string) => {
    if (!activityId) return;

    try {
      await deleteAssignmentMutation.mutateAsync({
        id: assignmentId,
        activityId,
      });
      
      toast({ title: "Участник удален" });
      onUpdate?.();
    } catch (error: any) {
      toast({
        title: "Ошибка удаления",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleRemoveCohort = async (assignmentId: string) => {
    if (!activityId) return;

    try {
      await deleteAssignmentMutation.mutateAsync({
        id: assignmentId,
        activityId,
      });
      
      toast({ title: "Группа удалена" });
      onUpdate?.();
    } catch (error: any) {
      toast({
        title: "Ошибка удаления",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleClose = () => {
    setSelectedParticipantIds([]);
    setSelectedCohortIds([]);
    setParticipantsSearchQuery("");
    setCohortsSearchQuery("");
    setParticipantsRoleFilter("all");
    onOpenChange(false);
  };

  if (!activity) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>
            Управление участниками: {activity.name}
          </DialogTitle>
          <DialogDescription>
            Управление участниками и группами тренировки
          </DialogDescription>
        </DialogHeader>
        
        <div className="flex-1 overflow-hidden flex flex-col gap-4">
          <Tabs defaultValue="participants" className="flex-1 flex flex-col overflow-hidden">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="participants">
                Участники ({filteredDirectMembers.length + filteredMembersFromCohorts.length})
              </TabsTrigger>
              <TabsTrigger value="add-participants">
                Добавить участников
              </TabsTrigger>
              <TabsTrigger value="cohorts">
                Группы ({assignedCohorts.length})
              </TabsTrigger>
              <TabsTrigger value="add-cohorts">
                Добавить группы
              </TabsTrigger>
            </TabsList>

            {/* Вкладка: Текущие участники */}
            <TabsContent value="participants" className="flex-1 flex flex-col overflow-hidden px-1">
              <div className="flex-1 flex flex-col overflow-hidden space-y-4">
                {/* Поиск */}
                <div className="space-y-2 flex-shrink-0">
                  <div className="flex gap-2">
                    <div className="flex-1 relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                      <Input
                        placeholder="Поиск по имени или email..."
                        value={participantsSearchQuery}
                        onChange={(e) => setParticipantsSearchQuery(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                    <Tabs value={participantsRoleFilter} onValueChange={(v) => setParticipantsRoleFilter(v as "students" | "staff" | "all")}>
                      <TabsList>
                        <TabsTrigger value="all">Все</TabsTrigger>
                        <TabsTrigger value="students">Ученики</TabsTrigger>
                        <TabsTrigger value="staff">Персонал</TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>
                </div>

                {/* Список текущих участников */}
                <div className="flex-1 overflow-auto">
                  {filteredDirectMembers.length === 0 && filteredMembersFromCohorts.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      {participantsSearchQuery || participantsRoleFilter !== "all"
                        ? "Участники не найдены" 
                        : "Нет назначенных участников"}
                    </p>
                  ) : (
                    <div className="grid gap-2 pr-2">
                      {filteredMembersFromCohorts.map((member: any) => {
                        const participant = member.participant;
                        if (!participant) return null;
                        
                        return (
                          <div
                            key={`${member.id}-${member.cohortId}`}
                            className="flex items-center justify-between p-3 rounded-lg border"
                          >
                            <div className="flex items-center gap-3">
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={participant.avatarUrl} />
                                <AvatarFallback>
                                  {participant.fullName?.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="font-medium">{participant.fullName || member.fullName}</p>
                                <p className="text-sm text-muted-foreground">{participant.email || member.email}</p>
                              </div>
                            </div>
                            <Badge variant="secondary" className="text-xs">
                              (из группы)
                            </Badge>
                          </div>
                        );
                      })}
                      {filteredDirectMembers.map((participant: ParticipantResponse) => {
                        const assignment = assignments.find((a: any) => a.memberId === participant.id);
                        if (!assignment) return null;
                        
                        return (
                          <div
                            key={participant.id}
                            className="flex items-center justify-between p-3 rounded-lg border"
                          >
                            <div className="flex items-center gap-3">
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={participant.avatarUrl} />
                                <AvatarFallback>
                                  {participant.fullName?.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="font-medium">{participant.fullName}</p>
                                <p className="text-sm text-muted-foreground">{participant.email}</p>
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveParticipant(assignment.id)}
                              disabled={deleteAssignmentMutation.isPending}
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* Вкладка: Добавить участников */}
            <TabsContent value="add-participants" className="flex-1 flex flex-col overflow-hidden">
              <div className="space-y-4 flex-1 flex flex-col overflow-hidden">
                {/* Фильтры и поиск */}
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <div className="flex-1 relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                      <Input
                        placeholder="Поиск по имени или email..."
                        value={participantsSearchQuery}
                        onChange={(e) => setParticipantsSearchQuery(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                    <Tabs value={participantsRoleFilter} onValueChange={(v) => setParticipantsRoleFilter(v as "students" | "staff" | "all")}>
                      <TabsList>
                        <TabsTrigger value="all">Все</TabsTrigger>
                        <TabsTrigger value="students">Ученики</TabsTrigger>
                        <TabsTrigger value="staff">Персонал</TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>
                </div>

                {/* Выбранные участники */}
                {selectedParticipantIds.length > 0 && (
                  <div className="flex flex-wrap gap-2 p-2 border rounded-lg bg-muted/50">
                    {selectedParticipantIds.map((participantId) => {
                      const participant = availableParticipants.find((p: ParticipantResponse) => p.id === participantId);
                      if (!participant) return null;
                      return (
                        <Badge
                          key={participantId}
                          variant="secondary"
                          className="flex items-center gap-1 pr-1"
                        >
                          {participant.fullName}
                          <button
                            onClick={() => handleToggleParticipant(participantId)}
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
                <div className="flex-1 overflow-auto border rounded-lg p-2">
                  {participantsLoading ? (
                    <div className="p-8 text-center text-muted-foreground">
                      Загрузка...
                    </div>
                  ) : availableParticipants.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground">
                      {participantsSearchQuery ? "Участники не найдены" : "Нет доступных участников для добавления"}
                    </div>
                  ) : (
                    <div className="divide-y">
                      {availableParticipants.map((participant: ParticipantResponse) => {
                        const isSelected = selectedParticipantIds.includes(participant.id);
                        const isAlreadyAssigned = directMemberIds.includes(participant.id) || 
                                                  membersFromCohorts.some((m: any) => m.id === participant.id);
                        
                        return (
                          <div
                            key={participant.id}
                            className={cn(
                              "flex items-center justify-between p-3 hover:bg-muted/50 cursor-pointer",
                              isSelected && "bg-primary/10"
                            )}
                            onClick={() => !isAlreadyAssigned && handleToggleParticipant(participant.id)}
                          >
                            <div className="flex items-center gap-3">
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={participant.avatarUrl} />
                                <AvatarFallback>
                                  {participant.fullName?.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="font-medium">{participant.fullName}</p>
                                <p className="text-sm text-muted-foreground">{participant.email}</p>
                                {typeof participant.role === 'string' && (
                                  <Badge variant="outline" className="mt-1 text-xs">
                                    {participant.role === "Owner" ? "Владелец" : 
                                     participant.role === "Admin" ? "Администратор" : 
                                     participant.role === "Trainer" ? "Тренер" : 
                                     participant.role === "Student" ? "Ученик" : participant.role}
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {isAlreadyAssigned && (
                                <Badge variant="secondary" className="text-xs">
                                  Уже назначен
                                </Badge>
                              )}
                              {!isAlreadyAssigned && (
                                <Checkbox
                                  checked={isSelected}
                                  onCheckedChange={() => handleToggleParticipant(participant.id)}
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

            {/* Вкладка: Текущие группы */}
            <TabsContent value="cohorts" className="flex-1 flex flex-col overflow-hidden px-1">
              <div className="flex-1 overflow-auto">
                {assignedCohorts.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    Нет назначенных групп
                  </p>
                ) : (
                  <div className="grid gap-2 pr-2">
                    {assignedCohorts.map((cohort) => {
                      const assignment = assignments.find((a: any) => a.participantGroupId === cohort.id);
                      if (!assignment) return null;
                      
                      return (
                        <div
                          key={cohort.id}
                          className="flex items-center justify-between p-3 rounded-lg border"
                        >
                          <div className="flex items-center gap-3">
                            <Users className="h-5 w-5 text-muted-foreground" />
                            <div>
                              <p className="font-medium">{cohort.name}</p>
                              <p className="text-sm text-muted-foreground">{cohort.description || "Без описания"}</p>
                              <Badge variant="outline" className="mt-1 text-xs">
                                {getCohortTypeLabel(cohort.type)}
                              </Badge>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveCohort(assignment.id)}
                            disabled={deleteAssignmentMutation.isPending}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* Вкладка: Добавить группы */}
            <TabsContent value="add-cohorts" className="flex-1 flex flex-col overflow-hidden px-1">
              <div className="space-y-4 flex-1 flex flex-col overflow-hidden">
                {/* Поиск */}
                <div className="space-y-2">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                    <Input
                      placeholder="Поиск группы..."
                      value={cohortsSearchQuery}
                      onChange={(e) => setCohortsSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                </div>

                {/* Выбранные группы */}
                {selectedCohortIds.length > 0 && (
                  <div className="flex flex-wrap gap-2 p-2 border rounded-lg bg-muted/50">
                    {selectedCohortIds.map((cohortId) => {
                      const cohort = availableCohorts.find((c) => c.id === cohortId);
                      if (!cohort) return null;
                      return (
                        <Badge
                          key={cohortId}
                          variant="secondary"
                          className="flex items-center gap-1 pr-1"
                        >
                          {cohort.name}
                          <button
                            onClick={() => handleToggleCohort(cohortId)}
                            className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                )}

                {/* Список доступных групп */}
                <div className="flex-1 overflow-auto border rounded-lg p-2">
                  {availableCohorts.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground">
                      {cohortsSearchQuery ? "Группы не найдены" : "Нет доступных групп для добавления"}
                    </div>
                  ) : (
                    <div className="divide-y">
                      {availableCohorts.map((cohort) => {
                        const isSelected = selectedCohortIds.includes(cohort.id);
                        const isAlreadyAssigned = assignedCohortIds.includes(cohort.id);
                        
                        return (
                          <div
                            key={cohort.id}
                            className={cn(
                              "flex items-center justify-between p-3 hover:bg-muted/50 cursor-pointer",
                              isSelected && "bg-primary/10"
                            )}
                            onClick={() => !isAlreadyAssigned && handleToggleCohort(cohort.id)}
                          >
                            <div className="flex items-center gap-3">
                              <Users className="h-10 w-10 text-muted-foreground" />
                              <div>
                                <p className="font-medium">{cohort.name}</p>
                                <p className="text-sm text-muted-foreground">{cohort.description || "Без описания"}</p>
                                <Badge variant="outline" className="mt-1 text-xs">
                                  {getCohortTypeLabel(cohort.type)}
                                </Badge>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {isAlreadyAssigned && (
                                <Badge variant="secondary" className="text-xs">
                                  Уже назначена
                                </Badge>
                              )}
                              {!isAlreadyAssigned && (
                                <Checkbox
                                  checked={isSelected}
                                  onCheckedChange={() => handleToggleCohort(cohort.id)}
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
          <Button variant="outline" onClick={handleClose}>
            Закрыть
          </Button>
          {selectedParticipantIds.length > 0 && (
            <Button
              onClick={handleAddParticipants}
              disabled={createAssignmentMutation.isPending}
            >
              {createAssignmentMutation.isPending
                ? "Добавление..."
                : `Добавить участников (${selectedParticipantIds.length})`}
            </Button>
          )}
          {selectedCohortIds.length > 0 && (
            <Button
              onClick={handleAddCohorts}
              disabled={createAssignmentMutation.isPending}
            >
              {createAssignmentMutation.isPending
                ? "Добавление..."
                : `Добавить группы (${selectedCohortIds.length})`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
