import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Dumbbell, Clock, Target, Trash2, Edit } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/auth-context";
import type { TrainingPlan } from "@shared/schema"; // TODO: Заменить на правильный тип

const trainingPlanFormSchema = z.object({
  title: z.string().min(1, "Название обязательно"),
  description: z.string().optional(),
  duration: z.number().optional(),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
});

type TrainingPlanFormValues = z.infer<typeof trainingPlanFormSchema>;

interface TrainingPlansTabProps {
  groupId?: string;
  classId?: string;
  isEditable?: boolean;
}

export function TrainingPlansTab({
  groupId,
  classId,
  isEditable = true,
}: TrainingPlansTabProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<TrainingPlan | null>(null);
  const { toast } = useToast();
  const { user } = useAuth();

  const queryParams = groupId ? `?groupId=${groupId}` : classId ? `?classId=${classId}` : "";
  const { data: trainingPlans = [], isLoading } = useQuery<TrainingPlan[]>({
    queryKey: ["/api/training-plans", groupId, classId],
    queryFn: async () => {
      const response = await fetch(`/api/training-plans${queryParams}`);
      if (!response.ok) throw new Error("Failed to fetch training plans");
      return response.json();
    },
  });

  const form = useForm<TrainingPlanFormValues>({
    resolver: zodResolver(trainingPlanFormSchema),
    defaultValues: {
      title: "",
      description: "",
      difficulty: "beginner",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: TrainingPlanFormValues) => {
      if (!user?.id) throw new Error("User not found");
      return await apiRequest("/api/training-plans", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          groupId,
          classId,
          createdBy: user.id,
          exercises: [],
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/training-plans"] });
      toast({ title: "План тренировки создан" });
      setIsDialogOpen(false);
      form.reset();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest(`/api/training-plans/${id}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/training-plans"] });
      toast({ title: "План удалён" });
    },
  });

  const getDifficultyLabel = (difficulty?: string) => {
    const labels: Record<string, string> = {
      beginner: "Начальный",
      intermediate: "Средний",
      advanced: "Продвинутый",
    };
    return difficulty ? labels[difficulty] : "-";
  };

  const getDifficultyColor = (difficulty?: string) => {
    const colors: Record<string, "default" | "secondary" | "destructive"> = {
      beginner: "default",
      intermediate: "secondary",
      advanced: "destructive",
    };
    return difficulty ? colors[difficulty] : "default";
  };

  if (isLoading) {
    return <div className="text-center py-8 text-muted-foreground">Загрузка...</div>;
  }

  return (
    <div className="space-y-4">
      {isEditable && (
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-lg font-semibold">Планы тренировок</h3>
            <p className="text-sm text-muted-foreground">
              Управление тренировочными программами
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" data-testid="button-add-training-plan">
                <Plus className="h-4 w-4 mr-2" />
                Добавить план
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Новый план тренировки</DialogTitle>
                <DialogDescription>
                  Создайте план тренировки для этой группы
                </DialogDescription>
              </DialogHeader>
              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}
                  className="space-y-4"
                >
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Название</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Силовая тренировка"
                            {...field}
                            data-testid="input-plan-title"
                          />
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
                            placeholder="Описание плана тренировки..."
                            {...field}
                            data-testid="input-plan-description"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="duration"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Длительность (мин)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              placeholder="60"
                              {...field}
                              onChange={(e) =>
                                field.onChange(e.target.value ? parseInt(e.target.value) : undefined)
                              }
                              data-testid="input-plan-duration"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="difficulty"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Сложность</FormLabel>
                          <Select value={field.value} onValueChange={field.onChange}>
                            <FormControl>
                              <SelectTrigger data-testid="select-difficulty">
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="beginner">Начальный</SelectItem>
                              <SelectItem value="intermediate">Средний</SelectItem>
                              <SelectItem value="advanced">Продвинутый</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsDialogOpen(false)}
                      data-testid="button-cancel"
                    >
                      Отмена
                    </Button>
                    <Button
                      type="submit"
                      disabled={createMutation.isPending}
                      data-testid="button-save-plan"
                    >
                      <Dumbbell className="h-4 w-4 mr-2" />
                      Создать
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {trainingPlans.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Dumbbell className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">Нет планов тренировок</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {isEditable
                ? "Создайте план тренировки для этой группы"
                : "Планы тренировок ещё не добавлены"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {trainingPlans.map((plan) => (
            <Card key={plan.id} data-testid={`plan-card-${plan.id}`}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="flex items-center gap-2">
                      <Dumbbell className="h-5 w-5" />
                      {plan.title}
                    </CardTitle>
                    {plan.description && (
                      <CardDescription className="mt-2">{plan.description}</CardDescription>
                    )}
                  </div>
                  {isEditable && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(plan.id)}
                      data-testid={`button-delete-plan-${plan.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {plan.difficulty && (
                    <Badge variant={getDifficultyColor(plan.difficulty)}>
                      <Target className="h-3 w-3 mr-1" />
                      {getDifficultyLabel(plan.difficulty)}
                    </Badge>
                  )}
                  {plan.duration && (
                    <Badge variant="secondary">
                      <Clock className="h-3 w-3 mr-1" />
                      {plan.duration} мин
                    </Badge>
                  )}
                  <Badge variant="outline">
                    {plan.exercises?.length || 0} упражнений
                  </Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
