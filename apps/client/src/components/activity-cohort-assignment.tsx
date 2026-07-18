import { useState } from "react";
import { Plus, Users, X, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { useAssignmentsQuery, useCreateAssignmentMutation, useDeleteAssignmentMutation } from "@/hooks/use-assignments";
import { useCohortsQuery } from "@/hooks/use-cohorts";
import { useToast } from "@/hooks/use-toast";
import type { ActivityItem } from "@/hooks/use-activities";
import { Link } from "wouter";

interface ActivityCohortAssignmentProps {
  activity: ActivityItem;
  onAssignmentChange?: () => void;
}

/**
 * Компонент для отображения и управления назначенными группами для тренировки
 */
export function ActivityCohortAssignment({ activity, onAssignmentChange }: ActivityCohortAssignmentProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { toast } = useToast();

  const { data: assignments = [], isLoading: assignmentsLoading } = useAssignmentsQuery({ 
    activityId: activity.id 
  });
  const { data: cohorts = [] } = useCohortsQuery();
  const createAssignmentMutation = useCreateAssignmentMutation();
  const deleteAssignmentMutation = useDeleteAssignmentMutation();

  // Находим назначенные группы
  const assignedCohorts = assignments
    .filter((a: any) => a.participantGroupId)
    .map((assignment: any) => {
      const cohort = cohorts.find((c) => c.id === assignment.participantGroupId);
      return cohort ? { ...cohort, assignmentId: assignment.id } : null;
    })
    .filter(Boolean) as (NonNullable<typeof cohorts[number]> & { assignmentId: string })[];

  // Доступные группы для назначения (не назначенные)
  const availableCohorts = cohorts.filter(
    (cohort) => 
      !assignedCohorts.some((ac) => ac.id === cohort.id) && !cohort.isArchived
  );

  const handleAddCohort = (cohortId: string) => {
    createAssignmentMutation.mutate(
      {
        activityId: activity.id,
        participantGroupId: cohortId,
      },
      {
        onSuccess: () => {
          toast({ title: "Группа добавлена к тренировке" });
          setIsDialogOpen(false);
          onAssignmentChange?.();
        },
        onError: (error: any) => {
          toast({
            title: "Ошибка добавления",
            description: error.message,
            variant: "destructive",
          });
        },
      }
    );
  };

  const handleRemoveCohort = (assignmentId: string, cohortName: string) => {
    deleteAssignmentMutation.mutate(
      { id: assignmentId, activityId: activity.id },
      {
        onSuccess: () => {
          toast({ title: `Группа "${cohortName}" удалена из тренировки` });
          onAssignmentChange?.();
        },
        onError: (error: any) => {
          toast({
            title: "Ошибка удаления",
            description: error.message,
            variant: "destructive",
          });
        },
      }
    );
  };

  if (assignmentsLoading) {
    return <div className="text-sm text-muted-foreground">Загрузка...</div>;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">Назначенные группы</span>
        </div>
        {availableCohorts.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setIsDialogOpen(true);
            }}
            className="h-7 text-xs"
          >
            <Plus className="h-3 w-3 mr-1" />
            Добавить
          </Button>
        )}
      </div>

      {assignedCohorts.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          Нет назначенных групп
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {assignedCohorts.map((cohort) => (
            <div
              key={cohort.id}
              className="flex items-center gap-1 px-2 py-1 bg-muted rounded-md text-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <Link href={`/cohorts/${cohort.id}`}>
                <Badge
                  variant="outline"
                  className="cursor-pointer hover:bg-muted-foreground/10"
                >
                  {cohort.name}
                </Badge>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="h-5 w-5 p-0 hover:bg-destructive/10"
                onClick={() => handleRemoveCohort(cohort.assignmentId, cohort.name)}
              >
                <X className="h-3 w-3 text-muted-foreground hover:text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Диалог добавления группы */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Добавить группу к тренировке</DialogTitle>
          </DialogHeader>
          <Command>
            <CommandInput placeholder="Поиск группы..." />
            <CommandList>
              <CommandEmpty>Группы не найдены</CommandEmpty>
              <CommandGroup>
                {availableCohorts.map((cohort) => (
                  <CommandItem
                    key={cohort.id}
                    value={cohort.name}
                    onSelect={() => handleAddCohort(cohort.id)}
                  >
                    <Check className={cn("mr-2 h-4 w-4 opacity-0")} />
                    <Users className="mr-2 h-4 w-4" />
                    <span>{cohort.name}</span>
                    <Badge variant="outline" className="ml-auto text-xs">
                      {cohort.type === "staff" ? "персонал" : cohort.type === "students" ? "учебная" : cohort.type === "mixed" ? "смешанная" : cohort.type}
                    </Badge>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}

