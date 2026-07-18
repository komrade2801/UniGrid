import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Edit, Trash2, AlertTriangle, Archive, Users, Search, X } from "lucide-react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type ParticipantGroup } from "@shared/schema";
import {
  useCohortsQuery,
  useCreateCohortMutation,
  useUpdateCohortMutation,
  useDeleteCohortMutation,
  useArchiveCohortMutation,
  useCohortMembersQuery,
  useAvailableMembersQuery,
  useAddCohortMembersMutation,
  useRemoveCohortMemberMutation,
} from "@/hooks/use-cohorts";
import { useToast } from "@/hooks/use-toast";
import { useCan, useRole } from "@/hooks/use-permissions";
import { PermissionGate } from "@/components/permission-gate";

// Схема валидации для формы учебной группы
const cohortFormSchema = z.object({
  name: z.string().min(1, "Название группы обязательно"),
  description: z.string().optional(),
  type: z.enum(["students", "staff", "mixed"]),
});

type CohortFormData = z.infer<typeof cohortFormSchema>;

/**
 * Страница управления учебными группами
 */
export default function CohortsPage() {
  const [, navigate] = useLocation();
  
  // State for Cohorts
  const [isCohortDialogOpen, setIsCohortDialogOpen] = useState(false);
  const [editingCohort, setEditingCohort] = useState<ParticipantGroup | null>(null);
  const [deleteCohortDialogOpen, setDeleteCohortDialogOpen] = useState(false);
  const [cohortToDelete, setCohortToDelete] = useState<ParticipantGroup | null>(null);
  const [deleteError, setDeleteError] = useState<{ message: string; details?: string } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  
  // State for Members Management
  const [membersDialogOpen, setMembersDialogOpen] = useState(false);
  const [cohortForMembers, setCohortForMembers] = useState<ParticipantGroup | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"students" | "staff" | "all">("all");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  // State for current members search and filter
  const [currentMembersSearch, setCurrentMembersSearch] = useState("");
  const [currentMembersFilter, setCurrentMembersFilter] = useState<"students" | "staff" | "all">("all");
  
  const { toast } = useToast();
  const role = useRole();

  // Разрешения
  const canCreate = useCan("groups.create");
  const canEdit = useCan("groups.edit");
  const canDelete = useCan("groups.delete");

  // Загружаем группы
  const { data: allCohorts = [], isLoading: cohortsLoading } = useCohortsQuery();

  // Фильтруем: скрываем архивные, если чекбокс не отмечен
  const cohorts = showArchived
    ? allCohorts
    : allCohorts.filter((c: ParticipantGroup) => !c.isArchived);
  
  // Подсчитываем архивные
  const archivedCohortsCount = allCohorts.filter((c: ParticipantGroup) => c.isArchived).length;

  const cohortForm = useForm<CohortFormData>({
    resolver: zodResolver(cohortFormSchema),
    defaultValues: {
      name: "",
      description: "",
      type: "students",
    },
  });

  const createCohortMutation = useCreateCohortMutation();
  const updateCohortMutation = useUpdateCohortMutation();
  const deleteCohortMutation = useDeleteCohortMutation();
  const archiveCohortMutation = useArchiveCohortMutation();
  const addMembersMutation = useAddCohortMembersMutation();
  const removeMemberMutation = useRemoveCohortMemberMutation();
  
  // Загружаем участников выбранной группы
  const { data: currentMembers = [] } = useCohortMembersQuery(cohortForMembers?.id || "");
  
  // Загружаем доступных участников для добавления
  const { data: availableMembers = [], isLoading: availableMembersLoading } = useAvailableMembersQuery(
    cohortForMembers?.id || "",
    searchQuery,
    roleFilter
  );

  const handleCreateCohort = () => {
    setEditingCohort(null);
    cohortForm.reset({
      name: "",
      description: "",
      type: "students",
    });
    setIsCohortDialogOpen(true);
  };

  const handleEditCohort = (cohort: ParticipantGroup) => {
    setEditingCohort(cohort);
    cohortForm.reset({
      name: cohort.name,
      description: cohort.description || "",
      type: cohort.type as "students" | "staff" | "mixed",
    });
    setIsCohortDialogOpen(true);
  };

  const handleDeleteCohortClick = (cohort: ParticipantGroup) => {
    setCohortToDelete(cohort);
    setDeleteError(null);
    setDeleteCohortDialogOpen(true);
  };

  const confirmDeleteCohort = () => {
    if (cohortToDelete) {
      deleteCohortMutation.mutate(cohortToDelete.id, {
        onSuccess: () => {
          toast({ title: "Учебная группа удалена" });
          setDeleteCohortDialogOpen(false);
          setCohortToDelete(null);
        },
        onError: (error: any) => {
          if (error.message?.includes("DEPENDENCY_EXISTS_SUGGEST_ARCHIVE")) {
            setDeleteError({
              message: "Невозможно удалить группу, так как у нее есть история.",
              details: "Вы можете архивировать её."
            });
          } else {
            toast({ 
              title: "Ошибка удаления", 
              description: error.message || "Не удалось удалить группу",
              variant: "destructive" 
            });
          }
        }
      });
    }
  };

  const handleArchiveCohort = () => {
    if (cohortToDelete) {
      archiveCohortMutation.mutate(cohortToDelete.id, {
        onSuccess: () => {
          toast({ title: "Учебная группа архивирована" });
          setDeleteCohortDialogOpen(false);
          setCohortToDelete(null);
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

  const handleCohortSubmit = (data: CohortFormData) => {
    if (editingCohort) {
      updateCohortMutation.mutate(
        { id: editingCohort.id, data },
        {
          onSuccess: () => {
            toast({ title: "Учебная группа обновлена" });
            setIsCohortDialogOpen(false);
            setEditingCohort(null);
            cohortForm.reset();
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
      createCohortMutation.mutate(data, {
        onSuccess: () => {
          toast({ title: "Учебная группа создана" });
          setIsCohortDialogOpen(false);
          cohortForm.reset();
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

  const getTypeLabel = (type: string) => {
    switch (type) {
      case "students":
        return "Учебная";
      case "staff":
        return "Персонал";
      case "mixed":
        return "Смешанная";
      default:
        return type;
    }
  };

  const handleOpenMembersDialog = (cohort: ParticipantGroup) => {
    setCohortForMembers(cohort);
    setMembersDialogOpen(true);
    setSelectedMemberIds([]);
    setSearchQuery("");
    setRoleFilter("all");
  };

  const handleToggleMember = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

  const handleAddMembers = () => {
    if (!cohortForMembers || selectedMemberIds.length === 0) return;

    addMembersMutation.mutate(
      { cohortId: cohortForMembers.id, memberIds: selectedMemberIds },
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
  };

  const handleRemoveMember = (memberId: string) => {
    if (!cohortForMembers) return;

    removeMemberMutation.mutate(
      { cohortId: cohortForMembers.id, memberId },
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
  };

  const isMemberSelected = (memberId: string) => selectedMemberIds.includes(memberId);
  const isMemberInCohort = (memberId: string) => 
    currentMembers.some((m: any) => m.id === memberId);

  // Фильтрация текущих участников по поиску и типу
  const filteredCurrentMembers = currentMembers.filter((member: any) => {
    // Фильтр по поиску
    if (currentMembersSearch) {
      const search = currentMembersSearch.toLowerCase();
      const matchesSearch = 
        member.fullName?.toLowerCase().includes(search) ||
        member.email?.toLowerCase().includes(search);
      if (!matchesSearch) return false;
    }

    // Фильтр по типу (только для смешанных групп)
    if (cohortForMembers?.type === "mixed" && currentMembersFilter !== "all") {
      // Используем точное сравнение ролей
      if (currentMembersFilter === "students") {
        // Фильтруем по ролям учеников: Student, Parent
        if (member.role !== "Student" && member.role !== "Parent") {
          return false;
        }
      } else if (currentMembersFilter === "staff") {
        // Фильтруем персонал: Owner, Admin, Trainer (не Student и не Parent)
        if (member.role === "Student" || member.role === "Parent") {
          return false;
        }
      }
    }

    return true;
  });

  if (cohortsLoading) {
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
          <h1 className="text-2xl sm:text-3xl font-bold">Учебные группы</h1>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Управление группами учеников и персонала
          </p>
        </div>
        
        <PermissionGate permission="groups.create">
          <Button 
            onClick={handleCreateCohort} 
            data-testid="button-create-cohort" 
            className="w-full sm:w-auto"
          >
            <Plus className="w-4 h-4 mr-2" />
            Создать
            </Button>
        </PermissionGate>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Список учебных групп</CardTitle>
              <CardDescription>
                Всего групп: {cohorts.length}
                {!showArchived && archivedCohortsCount > 0 && (
                  <span className="text-muted-foreground">
                    {" "}({archivedCohortsCount} в архиве)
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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Название</TableHead>
                <TableHead>Тип</TableHead>
                <TableHead>Описание</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead className="text-right">Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cohorts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Учебные группы не найдены
                  </TableCell>
                </TableRow>
              ) : (
                cohorts.map((cohort: ParticipantGroup) => (
                  <TableRow 
                    key={cohort.id}
                    className="cursor-pointer hover-elevate"
                    onClick={() => navigate(`/cohorts/${cohort.id}`)}
                  >
                    <TableCell className="font-medium">
                      {cohort.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{getTypeLabel(cohort.type)}</Badge>
                    </TableCell>
                    <TableCell className="max-w-xs truncate">
                      {cohort.description || "-"}
                    </TableCell>
                    <TableCell>
                      {cohort.isArchived ? (
                        <Badge variant="secondary">Архивная</Badge>
                      ) : (
                        <Badge variant="default">Активная</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                        <PermissionGate permission="groups.edit">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCohortForMembers(cohort);
                              setMembersDialogOpen(true);
                              setSelectedMemberIds([]);
                              setSearchQuery("");
                              setRoleFilter("all");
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
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditCohort(cohort);
                            }}
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                        </PermissionGate>
                        <PermissionGate permission="groups.delete">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCohortClick(cohort);
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </PermissionGate>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Диалог создания/редактирования учебной группы */}
      <Dialog open={isCohortDialogOpen} onOpenChange={setIsCohortDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCohort ? "Редактировать учебную группу" : "Создать учебную группу"}
            </DialogTitle>
            <DialogDescription>
              {editingCohort 
                ? "Внесите изменения в данные учебной группы"
                : "Заполните форму для создания новой учебной группы"
              }
            </DialogDescription>
          </DialogHeader>
          <Form {...cohortForm}>
            <form onSubmit={cohortForm.handleSubmit(handleCohortSubmit)} className="space-y-4 px-1">
              <FormField
                control={cohortForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Название группы <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Например: Группа А" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={cohortForm.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Описание</FormLabel>
                    <FormControl>
                      <Textarea 
                        {...field} 
                        placeholder="Описание группы"
                        rows={3}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={cohortForm.control}
                name="type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Тип группы <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <select 
                        className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        {...field}
                      >
                        <option value="students">Учебная</option>
                        <option value="staff">Персонал</option>
                        <option value="mixed">Смешанная</option>
                      </select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsCohortDialogOpen(false);
                    cohortForm.reset();
                    setEditingCohort(null);
                  }}
                >
                  Отмена
                </Button>
                <Button type="submit" disabled={createCohortMutation.isPending || updateCohortMutation.isPending}>
                  {editingCohort ? "Сохранить" : "Создать"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Диалог подтверждения удаления учебной группы */}
      <AlertDialog open={deleteCohortDialogOpen} onOpenChange={setDeleteCohortDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle>
                {deleteError ? "Невозможно удалить учебную группу" : "Удалить учебную группу?"}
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
                  Вы уверены, что хотите удалить учебную группу{" "}
                  <span className="font-semibold text-foreground">
                    {cohortToDelete?.name}
                  </span>
                  ? Это действие нельзя отменить. Учебная группа будет удалена безвозвратно.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setCohortToDelete(null);
              setDeleteError(null);
            }}>
              Отмена
            </AlertDialogCancel>
            {deleteError ? (
              <Button 
                onClick={handleArchiveCohort} 
                variant="secondary"
                disabled={archiveCohortMutation.isPending}
              >
                <Archive className="w-4 h-4 mr-2" />
                {archiveCohortMutation.isPending ? "Архивация..." : "Архивировать"}
              </Button>
            ) : (
              <AlertDialogAction
                onClick={confirmDeleteCohort}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deleteCohortMutation.isPending}
              >
                {deleteCohortMutation.isPending ? "Удаление..." : "Удалить"}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Диалог управления участниками */}
      <Dialog open={membersDialogOpen} onOpenChange={setMembersDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>
              Управление участниками: {cohortForMembers?.name}
            </DialogTitle>
            <DialogDescription>
              Добавьте или удалите участников из учебной группы
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 overflow-hidden flex flex-col gap-4">
            <Tabs defaultValue="current" className="flex-1 flex flex-col overflow-hidden">
              <TabsList>
                <TabsTrigger value="current">Текущие участники ({filteredCurrentMembers.length})</TabsTrigger>
                <TabsTrigger value="add">Добавить участников</TabsTrigger>
              </TabsList>

              <TabsContent value="current" className="flex-1 flex flex-col overflow-hidden px-1">
                <div className="flex-1 flex flex-col overflow-hidden space-y-4">
                  {/* Поиск и фильтр для текущих участников (только для смешанных групп) */}
                  {cohortForMembers?.type === "mixed" && (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <div className="flex-1 relative">
                          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                          <Input
                            placeholder="Поиск по имени или email..."
                            value={currentMembersSearch}
                            onChange={(e) => setCurrentMembersSearch(e.target.value)}
                            className="pl-9"
                          />
                        </div>
                        <Tabs value={currentMembersFilter} onValueChange={(v) => setCurrentMembersFilter(v as "students" | "staff" | "all")}>
                          <TabsList>
                            <TabsTrigger value="all">Все</TabsTrigger>
                            <TabsTrigger value="students">Ученики</TabsTrigger>
                            <TabsTrigger value="staff">Персонал</TabsTrigger>
                          </TabsList>
                        </Tabs>
                      </div>
                    </div>
                  )}

                  {/* Список текущих участников */}
                  <div className="flex-1 overflow-auto">
                    {filteredCurrentMembers.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        {currentMembersSearch || currentMembersFilter !== "all" 
                          ? "Участники не найдены" 
                          : "В группе пока нет участников"}
                      </p>
                    ) : (
                      <div className="grid gap-2 pr-2">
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
                              onClick={() => handleRemoveMember(member.id)}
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
                      <div className="flex-1 relative">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                        <Input
                          placeholder="Поиск по имени или email..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                      {/* Показываем фильтры только для смешанных групп */}
                      {cohortForMembers?.type === "mixed" && (
                        <Tabs value={roleFilter} onValueChange={(v) => setRoleFilter(v as "students" | "staff" | "all")}>
                          <TabsList>
                            <TabsTrigger value="all">Все</TabsTrigger>
                            <TabsTrigger value="students">Ученики</TabsTrigger>
                            <TabsTrigger value="staff">Персонал</TabsTrigger>
                          </TabsList>
                        </Tabs>
                      )}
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
                              onClick={() => handleToggleMember(memberId)}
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
                          const isSelected = isMemberSelected(member.id);
                          const isInCohort = isMemberInCohort(member.id);
                          
                          return (
                            <div
                              key={member.id}
                              className={cn(
                                "flex items-center justify-between p-3 hover:bg-muted/50 cursor-pointer",
                                isSelected && "bg-primary/10"
                              )}
                              onClick={() => !isInCohort && handleToggleMember(member.id)}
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
                                    onCheckedChange={() => handleToggleMember(member.id)}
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
                setCurrentMembersSearch("");
                setCurrentMembersFilter("all");
              }}
            >
              Закрыть
            </Button>
            {selectedMemberIds.length > 0 && (
              <Button
                onClick={handleAddMembers}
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
    </div>
  );
}

