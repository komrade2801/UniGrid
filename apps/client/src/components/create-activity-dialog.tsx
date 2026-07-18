import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueries } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Check, ChevronsUpDown, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { ScheduleBuilder, type ScheduleConfig } from "@/components/schedule-builder";
import { 
  useCreateActivityMutation, 
  useUpdateActivityMutation 
} from "@/hooks/use-activities";
import { useCreateAssignmentMutation } from "@/hooks/use-assignments";
import type { Activity, Location } from "@shared/schema";

// Схема валидации для формы тренировки
const activityFormSchema = z.object({
  name: z.string().min(1, "Название тренировки обязательно"),
  description: z.string().optional(),
  locationId: z.string().uuid("Выберите локацию"),
  color: z.string().optional(),
  scheduleConfig: z.any().optional(),
});

type ActivityFormData = z.infer<typeof activityFormSchema>;

interface CreateActivityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activity?: Activity | null; // Для режима редактирования
  preSelectedCohortId?: string | null; // Предзаполненная когорта
  onSuccess?: () => void; // Колбэк после успешного создания
}

export function CreateActivityDialog({ 
  open, 
  onOpenChange, 
  activity, 
  preSelectedCohortId,
  onSuccess 
}: CreateActivityDialogProps) {
  const isEditMode = !!activity;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"basic" | "schedule">("basic");
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig | null>(null);
  const [selectedCohortIds, setSelectedCohortIds] = useState<string[]>([]);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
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
  const createAssignmentMutation = useCreateAssignmentMutation();

  // Устанавливаем предзаполненную когорту при открытии диалога
  useEffect(() => {
    if (open && preSelectedCohortId && !isEditMode) {
      setSelectedCohortIds([preSelectedCohortId]);
    } else if (open && !preSelectedCohortId && !isEditMode) {
      setSelectedCohortIds([]);
    }
  }, [open, preSelectedCohortId, isEditMode]);

  // Инициализация формы при редактировании
  useEffect(() => {
    if (open && activity) {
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
    } else if (open && !activity) {
      form.reset({
        name: "",
        description: "",
        locationId: "",
        color: "",
        scheduleConfig: null,
      });
      setScheduleConfig(null);
    }
  }, [open, activity, form]);

  // Автоматическое переключение на вкладку с ошибкой валидации
  useEffect(() => {
    const { errors, isSubmitted } = form.formState;
    if (!isSubmitted || Object.keys(errors).length === 0) return;
    
    if (errors.name || errors.description || errors.locationId) {
      setActiveTab("basic");
    } else if (errors.scheduleConfig) {
      setActiveTab("schedule");
    }
  }, [form.formState.errors, form.formState.isSubmitted]);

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

    if (isEditMode && activity) {
      updateMutation.mutate(
        { id: activity.id, data: payload },
        {
          onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ["activities"] });
            await queryClient.invalidateQueries({ queryKey: ["events"] });
            toast({ title: "Тренировка обновлена" });
            onOpenChange(false);
            onSuccess?.();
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
          // Создаем назначения для предзаполненной когорты
          if (newActivity?.id && selectedCohortIds.length > 0) {
            for (const cohortId of selectedCohortIds) {
              await createAssignmentMutation.mutateAsync({
                activityId: newActivity.id,
                participantGroupId: cohortId,
              });
            }
          }

          await queryClient.invalidateQueries({ queryKey: ["activities"] });
          await queryClient.invalidateQueries({ queryKey: ["events"] });
          await queryClient.invalidateQueries({ queryKey: ["assignments"] });
          if (selectedCohortIds.length > 0) {
            selectedCohortIds.forEach((cohortId) => {
              queryClient.invalidateQueries({ queryKey: ["cohorts", cohortId, "members"] });
            });
          }
          
          toast({ title: "Тренировка создана" });
          onOpenChange(false);
          onSuccess?.();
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditMode ? "Редактировать тренировку" : "Создать тренировку"}
          </DialogTitle>
          <DialogDescription>
            {isEditMode
              ? "Внесите изменения в данные тренировки"
              : "Заполните форму для создания новой тренировки"}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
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
                  onOpenChange(false);
                  form.reset();
                  setSelectedCohortIds([]);
                }}
              >
                Отмена
              </Button>
              <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                {isEditMode ? "Сохранить" : "Создать"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
