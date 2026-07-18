import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Bell, Check, ChevronsUpDown, Send } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { client } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCan, useRole } from "@/hooks/use-permissions";
import { cn } from "@/lib/utils";

export default function AdminNotifications() {
  const [message, setMessage] = useState("");
  const [recipient, setRecipient] = useState("all");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const role = useRole();
  const canManage = useCan("notifications.manage");

  const { data: settings } = useQuery({
    queryKey: ["notifications", "settings"],
    enabled: canManage,
    queryFn: async () => {
      const res = await client.api.notifications.settings.$get();
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось получить настройки уведомлений");
      }
      return (await res.json()) as {
        settings: {
          classReminders: boolean;
          classReminderHoursBefore: number;
          paymentNotifications: boolean;
          documentNotifications: boolean;
          absenceReminders: boolean;
          weeklyReports: boolean;
        };
      };
    },
  });

  const [auto, setAuto] = useState({
    classReminders: true,
    classReminderHoursBefore: 1,
    paymentNotifications: true,
    documentNotifications: true,
    absenceReminders: true,
    weeklyReports: false,
  });

  useEffect(() => {
    if (settings?.settings) setAuto(settings.settings);
  }, [settings]);

  const classReminderHoursOptions = useMemo(() => Array.from({ length: 12 }, (_, i) => i + 1), []);
  const formatRuHours = (n: number) => {
    const nn = Math.abs(Math.trunc(n));
    const mod10 = nn % 10;
    const mod100 = nn % 100;
    const word =
      mod10 === 1 && mod100 !== 11
        ? "час"
        : mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)
          ? "часа"
          : "часов";
    return `${nn} ${word}`;
  };

  const { data: notificationGroups } = useQuery({
    queryKey: ["notifications", "groups"],
    queryFn: async () => {
      const res = await client.api.notifications.groups.$get();
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось получить список групп");
      }
      return (await res.json()) as { items: Array<{ id: string; name: string }> };
    },
  });

  const groups = notificationGroups?.items ?? [];

  useEffect(() => {
    // Для тренера разрешаем только рассылки по ученикам/родителям
    if (role === "Trainer" && recipient !== "students" && recipient !== "parents") {
      setRecipient("students");
    }
  }, [role, recipient]);

  useEffect(() => {
    // Автовыбор, если у тренера ровно 1 группа
    if (role === "Trainer" && groupIds.length === 0 && groups.length === 1) {
      setGroupIds([groups[0].id]);
    }
  }, [role, groupIds.length, groups]);

  useEffect(() => {
    // Убираем выбранные группы, которые больше недоступны
    if (groupIds.length === 0 || groups.length === 0) return;
    const allowed = new Set(groups.map((g) => g.id));
    const next = groupIds.filter((id) => allowed.has(id));
    if (next.length !== groupIds.length) setGroupIds(next);
  }, [groupIds, groups]);

  const updateSettingsMutation = useMutation({
    mutationFn: async (patch: Partial<typeof auto>) => {
      const res = await client.api.notifications.settings.$patch({ json: patch as any });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось сохранить настройки уведомлений");
      }
      return await res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications", "settings"] });
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось сохранить настройки",
        variant: "destructive",
      });
    },
  });

  const { data: history } = useQuery({
    queryKey: ["notifications", "history"],
    queryFn: async () => {
      const res = await client.api.notifications.history.$get({ query: { limit: "20", offset: "0" } as any });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось получить историю уведомлений");
      }
      return (await res.json()) as { items: Array<{ id: string; message: string; recipientGroup: string; createdAt: string }> };
    },
  });

  const sentNotifications = useMemo(() => {
    const items = history?.items ?? [];
    return items.map((n) => ({
      id: n.id,
      message: n.message,
      recipient: n.recipientGroup,
      date: new Date(n.createdAt).toLocaleString("ru-RU"),
      status: "sent" as const,
    }));
  }, [history]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      const res = await client.api.notifications.send.$post({
        json: { recipient: recipient as any, message, groupIds: groupIds.length > 0 ? groupIds : undefined },
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось отправить уведомление");
      }
      return await res.json();
    },
    onSuccess: () => {
      toast({
        title: "Уведомление отправлено",
        description: "Уведомление поставлено в очередь отправки (Telegram/MAX — если привязано и включено)",
      });
      setMessage("");
      qc.invalidateQueries({ queryKey: ["notifications", "history"] });
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось отправить уведомление",
        variant: "destructive",
      });
    },
  });

  const selectedGroups = useMemo(() => {
    const byId = new Map(groups.map((g) => [g.id, g] as const));
    return groupIds.map((id) => byId.get(id)).filter(Boolean) as Array<{ id: string; name: string }>;
  }, [groupIds, groups]);

  const groupSendCompatible = recipient === "students" || recipient === "parents";
  const sendDisabled =
    !message.trim() ||
    (role === "Trainer" && groupIds.length === 0) ||
    (groupIds.length > 0 && !groupSendCompatible);

  const handleSendNotification = () => {
    sendMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Настройка уведомлений</h1>
        <p className="text-muted-foreground">Отправка и управление уведомлениями</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Отправить уведомление</CardTitle>
            <CardDescription>Создайте и отправьте уведомление пользователям</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="recipient">Получатели</Label>
              <Select value={recipient} onValueChange={setRecipient}>
                <SelectTrigger id="recipient" data-testid="select-recipients">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {role !== "Trainer" && (
                    <SelectItem value="all">{role === "Admin" ? "Пользователи" : "Все пользователи"}</SelectItem>
                  )}
                  <SelectItem value="students">
                    {groupIds.length > 0 ? "Ученики выбранных групп" : role === "Admin" ? "Ученики" : "Все ученики"}
                  </SelectItem>
                  <SelectItem value="parents">
                    {groupIds.length > 0 ? "Родители учеников выбранных групп" : role === "Admin" ? "Родители" : "Все родители"}
                  </SelectItem>
                  {role !== "Trainer" && <SelectItem value="trainers">{role === "Admin" ? "Тренеры" : "Все тренеры"}</SelectItem>}
                  {role !== "Trainer" && role !== "Admin" && (
                    <SelectItem value="admins">Все администраторы</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Группы</Label>
              <Popover open={groupsOpen} onOpenChange={setGroupsOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={groupsOpen}
                    className="w-full justify-between"
                    data-testid="select-notification-groups"
                  >
                    {selectedGroups.length === 0
                      ? "Выберите группы..."
                      : selectedGroups.length === 1
                        ? selectedGroups[0].name
                        : `Выбрано групп: ${selectedGroups.length}`}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Поиск группы..." />
                    <CommandList>
                      <CommandEmpty>Группы не найдены</CommandEmpty>
                      <CommandGroup>
                        {groups.map((g) => {
                          const isSelected = groupIds.includes(g.id);
                          return (
                            <CommandItem
                              key={g.id}
                              value={g.name}
                              onSelect={() => {
                                setGroupIds((prev) =>
                                  prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                                );
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", isSelected ? "opacity-100" : "opacity-0")} />
                              <span>{g.name}</span>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {selectedGroups.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedGroups.map((g) => (
                    <Badge
                      key={g.id}
                      variant="secondary"
                      className="cursor-pointer"
                      onClick={() => setGroupIds((prev) => prev.filter((id) => id !== g.id))}
                      title="Нажмите, чтобы убрать"
                    >
                      {g.name}
                    </Badge>
                  ))}
                  <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => setGroupIds([])}>
                    Очистить
                  </Button>
                </div>
              )}

              {groupIds.length > 0 && !groupSendCompatible && (
                <p className="text-sm text-muted-foreground">
                  Выбраны группы — для них доступны получатели только <b>Ученики</b> или <b>Родители</b>.
                </p>
              )}
              {role === "Trainer" && groupIds.length === 0 && (
                <p className="text-sm text-muted-foreground">Тренеру нужно выбрать группу для отправки уведомления.</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="message">Сообщение</Label>
              <Textarea
                id="message"
                placeholder="Введите текст уведомления..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
                data-testid="textarea-notification-message"
              />
            </div>

            <Button
              className="w-full"
              onClick={handleSendNotification}
              disabled={sendDisabled}
              data-testid="button-send-notification"
            >
              <Send className="h-4 w-4 mr-2" />
              Отправить уведомление
            </Button>
          </CardContent>
        </Card>

        {canManage ? (
          <Card>
            <CardHeader>
              <CardTitle>Автоматические уведомления</CardTitle>
              <CardDescription>Настройка автоматических уведомлений</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Напоминания о занятиях</Label>
                  <p className="text-sm text-muted-foreground">За {formatRuHours(auto.classReminderHoursBefore)} до начала</p>
                </div>
                <div className="flex items-center gap-3">
                  <Select
                    value={String(auto.classReminderHoursBefore)}
                    onValueChange={(v) => {
                      const hours = Math.min(12, Math.max(1, Number(v) || 1));
                      const next = { ...auto, classReminderHoursBefore: hours };
                      setAuto(next);
                      updateSettingsMutation.mutate({ classReminderHoursBefore: hours });
                    }}
                  >
                    <SelectTrigger
                      className="w-[140px]"
                      disabled={!auto.classReminders}
                      data-testid="select-class-reminder-hours"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {classReminderHoursOptions.map((h) => (
                        <SelectItem key={h} value={String(h)}>
                          {formatRuHours(h)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Switch
                    checked={auto.classReminders}
                    onCheckedChange={(v) => {
                      const next = { ...auto, classReminders: v };
                      setAuto(next);
                      updateSettingsMutation.mutate({ classReminders: v });
                    }}
                    data-testid="switch-class-reminders"
                  />
                </div>
              </div>
              {/* Переключатели "оплаты / документы" скрыты (функционал в разработке) */}
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Напоминания об отсутствии</Label>
                  <p className="text-sm text-muted-foreground">При пропуске занятия</p>
                </div>
                <Switch
                  checked={auto.absenceReminders}
                  onCheckedChange={(v) => {
                    const next = { ...auto, absenceReminders: v };
                    setAuto(next);
                    updateSettingsMutation.mutate({ absenceReminders: v });
                  }}
                  data-testid="switch-absence-reminders"
                />
              </div>
              {/* Переключатель "еженедельные отчёты" скрыт (функционал в разработке) */}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Автоматические уведомления</CardTitle>
              <CardDescription>Доступно только администраторам</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              У вас нет прав на изменение настроек автоматических уведомлений.
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>История отправленных уведомлений</CardTitle>
          <CardDescription>Последние отправленные уведомления</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {sentNotifications.map((notif) => (
              <div key={notif.id} className="flex items-start justify-between rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                    <Bell className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-medium">{notif.message}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="secondary">{notif.recipient}</Badge>
                      <span className="text-xs text-muted-foreground">{notif.date}</span>
                    </div>
                  </div>
                </div>
                <Badge variant="default">Отправлено</Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
