import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, BookOpen, Calendar as CalendarIcon, Users, Trash2, CheckCircle2 } from "lucide-react";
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
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/auth-context";
// TODO: Заменить на Event.materials.homework
interface Homework {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  attachments?: any[];
  submissions?: any[];
}
import { format } from "date-fns";
import { ru } from "date-fns/locale";

const homeworkFormSchema = z.object({
  title: z.string().min(1, "Название обязательно"),
  description: z.string().optional(),
  dueDate: z.string().optional(),
});

type HomeworkFormValues = z.infer<typeof homeworkFormSchema>;

interface HomeworkTabProps {
  groupId?: string;
  classId?: string;
  assignedTo?: string[];
  isTrainer?: boolean;
  isStudent?: boolean;
}

export function HomeworkTab({
  groupId,
  classId,
  assignedTo = [],
  isTrainer = false,
  isStudent = false,
}: HomeworkTabProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { toast } = useToast();
  const { user } = useAuth();

  const queryParams = groupId ? `?groupId=${groupId}` : classId ? `?classId=${classId}` : "";
  const { data: homework = [], isLoading } = useQuery<Homework[]>({
    queryKey: ["/api/homework", groupId, classId],
    queryFn: async () => {
      const response = await fetch(`/api/homework${queryParams}`);
      if (!response.ok) throw new Error("Failed to fetch homework");
      return response.json();
    },
  });

  const form = useForm<HomeworkFormValues>({
    resolver: zodResolver(homeworkFormSchema),
    defaultValues: {
      title: "",
      description: "",
      dueDate: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: HomeworkFormValues) => {
      if (!user?.id) throw new Error("User not found");
      return await apiRequest("/api/homework", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          groupId,
          classId,
          assignedBy: user.id,
          assignedTo,
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/homework"] });
      toast({ title: "Домашнее задание создано" });
      setIsDialogOpen(false);
      form.reset();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest(`/api/homework/${id}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/homework"] });
      toast({ title: "Задание удалено" });
    },
  });

  const getCompletionStats = (hw: Homework) => {
    const total = hw.assignedTo.length;
    const completed = hw.submissions?.filter((s) => s.status === "completed").length || 0;
    return { completed, total };
  };

  if (isLoading) {
    return <div className="text-center py-8 text-muted-foreground">Загрузка...</div>;
  }

  return (
    <div className="space-y-4">
      {isTrainer && (
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-lg font-semibold">Домашние задания</h3>
            <p className="text-sm text-muted-foreground">
              Управление домашними заданиями для учеников
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" data-testid="button-add-homework">
                <Plus className="h-4 w-4 mr-2" />
                Добавить задание
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Новое домашнее задание</DialogTitle>
                <DialogDescription>
                  Создайте домашнее задание для учеников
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
                            placeholder="Упражнения по технике"
                            {...field}
                            data-testid="input-homework-title"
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
                            placeholder="Подробное описание задания..."
                            {...field}
                            data-testid="input-homework-description"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="dueDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Срок сдачи</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            {...field}
                            data-testid="input-homework-due-date"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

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
                      data-testid="button-save-homework"
                    >
                      <BookOpen className="h-4 w-4 mr-2" />
                      Создать
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {homework.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <BookOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">Нет домашних заданий</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {isTrainer
                ? "Создайте домашнее задание для учеников"
                : "Домашние задания ещё не назначены"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {homework.map((hw) => {
            const stats = getCompletionStats(hw);
            const completionRate = stats.total > 0 ? (stats.completed / stats.total) * 100 : 0;

            return (
              <Card key={hw.id} data-testid={`homework-card-${hw.id}`}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="flex items-center gap-2">
                        <BookOpen className="h-5 w-5" />
                        {hw.title}
                      </CardTitle>
                      {hw.description && (
                        <CardDescription className="mt-2">{hw.description}</CardDescription>
                      )}
                    </div>
                    {isTrainer && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteMutation.mutate(hw.id)}
                        data-testid={`button-delete-homework-${hw.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {hw.dueDate && (
                      <Badge variant="outline">
                        <CalendarIcon className="h-3 w-3 mr-1" />
                        Срок: {format(new Date(hw.dueDate), "d MMMM yyyy", { locale: ru })}
                      </Badge>
                    )}
                    <Badge variant="secondary">
                      <Users className="h-3 w-3 mr-1" />
                      {hw.assignedTo.length} {hw.assignedTo.length === 1 ? "ученик" : "учеников"}
                    </Badge>
                    {isTrainer && (
                      <Badge variant={completionRate === 100 ? "default" : "outline"}>
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        Выполнено: {stats.completed}/{stats.total}
                      </Badge>
                    )}
                    {hw.attachments && hw.attachments.length > 0 && (
                      <Badge variant="outline">
                        {hw.attachments.length} {hw.attachments.length === 1 ? "файл" : "файлов"}
                      </Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
