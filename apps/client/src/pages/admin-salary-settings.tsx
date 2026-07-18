import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/data-table";
import { Plus, DollarSign } from "lucide-react";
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
import type { SalarySettings, OrganizationMember } from "@shared/schema";

const salaryFormSchema = z.object({
  staffId: z.string().min(1, "Выберите сотрудника"),
  staffName: z.string().min(1, "Имя обязательно"),
  role: z.enum(["trainer", "administrator"]),
  salaryType: z.enum(["fixed", "hourly", "percentage", "per_class"]),
  fixedAmount: z.number().optional(),
  hourlyRate: z.number().optional(),
  percentageRate: z.number().min(1).max(100).optional(),
  perClassRate: z.number().optional(),
  notes: z.string().optional(),
});

type SalaryFormValues = z.infer<typeof salaryFormSchema>;

export default function OwnerSalarySettings() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingSetting, setEditingSetting] = useState<SalarySettings | null>(null);
  const { toast } = useToast();

  const { data: salarySettings = [] } = useQuery<SalarySettings[]>({
    queryKey: ["/api/salary-settings"],
  });

  const { data: participants = [] } = useQuery({
    queryKey: ["/api/participants"],
    queryFn: async () => {
      const { getParticipants } = await import("@/lib/api-participants");
      return getParticipants();
    },
  });

  const staff = participants.filter(
    (p) => p.role === "trainer" || p.role === "administrator"
  );

  const form = useForm<SalaryFormValues>({
    resolver: zodResolver(salaryFormSchema),
    defaultValues: {
      salaryType: "fixed",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: SalaryFormValues) => {
      return await apiRequest("/api/salary-settings", {
        method: "POST",
        body: JSON.stringify({ ...data, isActive: true }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/salary-settings"] });
      toast({ title: "Настройки зарплаты созданы" });
      setIsDialogOpen(false);
      form.reset();
    },
    onError: () => {
      toast({ title: "Ошибка при создании", variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<SalaryFormValues> }) => {
      return await apiRequest(`/api/salary-settings/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/salary-settings"] });
      toast({ title: "Настройки обновлены" });
      setIsDialogOpen(false);
      setEditingSetting(null);
      form.reset();
    },
    onError: () => {
      toast({ title: "Ошибка при обновлении", variant: "destructive" });
    },
  });

  const onSubmit = (data: SalaryFormValues) => {
    if (editingSetting) {
      updateMutation.mutate({ id: editingSetting.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleEdit = (setting: SalarySettings) => {
    setEditingSetting(setting);
    form.reset({
      staffId: setting.staffId,
      staffName: setting.staffName,
      role: setting.role as "trainer" | "administrator",
      salaryType: setting.salaryType as any,
      fixedAmount: setting.fixedAmount ?? undefined,
      hourlyRate: setting.hourlyRate ?? undefined,
      percentageRate: setting.percentageRate ?? undefined,
      perClassRate: setting.perClassRate ?? undefined,
      notes: setting.notes ?? undefined,
    });
    setIsDialogOpen(true);
  };

  const getSalaryTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      fixed: "Фиксированная",
      hourly: "Почасовая",
      percentage: "Процент от дохода",
      per_class: "За событие",
    };
    return labels[type] || type;
  };

  const getSalaryDisplay = (setting: SalarySettings) => {
    switch (setting.salaryType) {
      case "fixed":
        return `₽${setting.fixedAmount?.toLocaleString()}/мес`;
      case "hourly":
        return `₽${setting.hourlyRate}/час`;
      case "percentage":
        return `${setting.percentageRate}% от дохода`;
      case "per_class":
        return `₽${setting.perClassRate}/событие`;
      default:
        return "-";
    }
  };

  const salaryType = form.watch("salaryType");
  const selectedStaffId = form.watch("staffId");

  const columns = [
    { key: "staffName", label: "Сотрудник" },
    {
      key: "role",
      label: "Роль",
      render: (item: SalarySettings) => (
        <Badge variant="secondary">
          {item.role === "trainer" ? "Тренер" : "Администратор"}
        </Badge>
      ),
    },
    {
      key: "salaryType",
      label: "Тип оплаты",
      render: (item: SalarySettings) => getSalaryTypeLabel(item.salaryType),
    },
    {
      key: "amount",
      label: "Сумма",
      render: (item: SalarySettings) => (
        <span className="font-semibold">{getSalaryDisplay(item)}</span>
      ),
    },
    {
      key: "status",
      label: "Статус",
      render: (item: SalarySettings) => (
        <Badge variant={item.isActive ? "default" : "secondary"}>
          {item.isActive ? "Активно" : "Неактивно"}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Настройки зарплаты</h1>
          <p className="text-muted-foreground">
            Управление формами оплаты труда персонала
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingSetting(null);
                form.reset({ salaryType: "fixed" });
              }}
              data-testid="button-add-salary-setting"
            >
              <Plus className="h-4 w-4 mr-2" />
              Добавить настройку
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingSetting ? "Редактировать настройки" : "Новая настройка зарплаты"}
              </DialogTitle>
              <DialogDescription>
                Настройте форму оплаты труда для сотрудника
              </DialogDescription>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 px-1">
                <FormField
                  control={form.control}
                  name="staffId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Сотрудник <span className="text-destructive">*</span></FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={(value) => {
                          field.onChange(value);
                          const selectedStaff = staff.find((s) => s.id === value);
                          if (selectedStaff) {
                            form.setValue("staffName", selectedStaff.name);
                            form.setValue(
                              "role",
                              selectedStaff.role as "trainer" | "administrator"
                            );
                          }
                        }}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-staff">
                            <SelectValue placeholder="Выберите сотрудника" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {staff.map((member) => (
                            <SelectItem key={member.id} value={member.id}>
                              {member.name} ({member.role === "trainer" ? "Тренер" : "Администратор"})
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
                  name="salaryType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Тип оплаты <span className="text-destructive">*</span></FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger data-testid="select-salary-type">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="fixed">Фиксированная (в месяц)</SelectItem>
                          <SelectItem value="hourly">Почасовая</SelectItem>
                          <SelectItem value="percentage">Процент от дохода</SelectItem>
                          <SelectItem value="per_class">За событие</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {salaryType === "fixed" && (
                  <FormField
                    control={form.control}
                    name="fixedAmount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Фиксированная сумма (₽/месяц)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="50000"
                            {...field}
                            onChange={(e) => field.onChange(parseInt(e.target.value))}
                            data-testid="input-fixed-amount"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {salaryType === "hourly" && (
                  <FormField
                    control={form.control}
                    name="hourlyRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Ставка за час (₽)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="500"
                            {...field}
                            onChange={(e) => field.onChange(parseInt(e.target.value))}
                            data-testid="input-hourly-rate"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {salaryType === "percentage" && (
                  <FormField
                    control={form.control}
                    name="percentageRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Процент от дохода (%)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="1"
                            max="100"
                            placeholder="30"
                            {...field}
                            onChange={(e) => field.onChange(parseInt(e.target.value))}
                            data-testid="input-percentage-rate"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {salaryType === "per_class" && (
                  <FormField
                    control={form.control}
                    name="perClassRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Оплата за событие (₽)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="1000"
                            {...field}
                            onChange={(e) => field.onChange(parseInt(e.target.value))}
                            data-testid="input-per-class-rate"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Примечания</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Дополнительная информация о зарплате..."
                          {...field}
                          data-testid="input-notes"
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
                    onClick={() => {
                      setIsDialogOpen(false);
                      setEditingSetting(null);
                      form.reset();
                    }}
                    data-testid="button-cancel"
                  >
                    Отмена
                  </Button>
                  <Button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    data-testid="button-save-salary-setting"
                  >
                    <DollarSign className="h-4 w-4 mr-2" />
                    {editingSetting ? "Сохранить" : "Создать"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Персонал и настройки оплаты</CardTitle>
          <CardDescription>
            {salarySettings.length} {salarySettings.length === 1 ? "настройка" : "настроек"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {salarySettings.length === 0 ? (
            <div className="text-center py-12">
              <DollarSign className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">Нет настроек зарплаты</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Добавьте настройки для управления оплатой труда персонала
              </p>
            </div>
          ) : (
            <DataTable
              data={salarySettings}
              columns={columns}
              onEdit={handleEdit}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
