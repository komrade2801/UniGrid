import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/auth-context";
import { usePermissions, useCan, useRole } from "@/hooks/use-permissions";
import {
  MENU_VISIBILITY_OPTIONS,
  getMenuVisibilityDefault,
  type MenuVisibilityPrefs,
  type MenuVisibilityKey,
} from "@/lib/menu-visibility";
import { ThemeToggle } from "@/components/theme-toggle";
import { client } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

// Схема валидации для профиля
const profileSchema = z.object({
  fullName: z.string().min(1, "Имя обязательно").max(255, "Имя слишком длинное"),
  email: z.string().email("Некорректный email").max(255).nullable().or(z.literal("")),
  phone: z.string().max(50).nullable().or(z.literal("")),
  bio: z.string().optional(),
});

type ProfileFormData = z.infer<typeof profileSchema>;

// Схема валидации для смены пароля
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Текущий пароль обязателен"),
  newPassword: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
  confirmPassword: z.string().min(1, "Подтверждение пароля обязательно"),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "Пароли не совпадают",
  path: ["confirmPassword"],
});

type ChangePasswordFormData = z.infer<typeof changePasswordSchema>;

// Схема валидации для смены логина
const changeLoginSchema = z.object({
  login: z
    .string()
    .min(3, "Логин должен быть минимум 3 символа")
    .max(50, "Логин не должен превышать 50 символов")
    .regex(/^[a-zA-Z0-9_]+$/, "Логин может содержать только буквы, цифры и подчеркивание"),
});

type ChangeLoginFormData = z.infer<typeof changeLoginSchema>;

/** Строка переключателя видимости раздела: показывается только при наличии права на просмотр раздела */
function MenuVisibilityRow({
  option,
  checked,
  onCheckedChange,
  disabled,
}: {
  option: (typeof MENU_VISIBILITY_OPTIONS)[number];
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
  disabled: boolean;
}) {
  const role = useRole();
  const roleLower = role?.toLowerCase() ?? "";
  if (option.hideForRoles?.includes(roleLower as "trainer" | "parent" | "student")) {
    return null;
  }
  if (option.showOnlyForRoles && !option.showOnlyForRoles.includes(roleLower as "trainer" | "parent" | "student")) {
    return null;
  }
  const can = useCan(option.permission ?? "participants.viewProfile");
  if (!can) return null;
  return (
    <div className="flex items-center justify-between">
      <div className="space-y-0.5">
        <Label>{option.label}</Label>
        <p className="text-sm text-muted-foreground">Показывать в боковой панели</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        data-testid={`switch-menu-${option.key}`}
      />
    </div>
  );
}

export default function PersonalSettings() {
  const { toast } = useToast();
  const { user, userProfile } = useAuth();
  const permissions = usePermissions();
  const queryClient = useQueryClient();
  const role = useRole();
  const [selectedSetting, setSelectedSetting] = useState<string>("profile");

  type NotificationPrefs = {
    telegram: boolean;
    classReminders: boolean;
    absenceReminders: boolean;
  };

  const [prefs, setPrefs] = useState<NotificationPrefs>({
    telegram: userProfile?.user.profileData?.notificationPreferences?.telegram ?? true,
    classReminders: userProfile?.user.profileData?.notificationPreferences?.classReminders ?? true,
    absenceReminders: userProfile?.user.profileData?.notificationPreferences?.absenceReminders ?? true,
  });

  const defaults = getMenuVisibilityDefault();
  const savedMenuVisibility = userProfile?.user?.profileData?.menuVisibility as MenuVisibilityPrefs | undefined;
  const [menuVisibility, setMenuVisibility] = useState<MenuVisibilityPrefs>(() => ({
    ...defaults,
    ...savedMenuVisibility,
  }));

  // Синхронизируем локальный state с профилем (например, после рефетча /me)
  useEffect(() => {
    setPrefs({
      telegram: userProfile?.user.profileData?.notificationPreferences?.telegram ?? true,
      classReminders: userProfile?.user.profileData?.notificationPreferences?.classReminders ?? true,
      absenceReminders: userProfile?.user.profileData?.notificationPreferences?.absenceReminders ?? true,
    });
  }, [userProfile?.user.profileData?.notificationPreferences]);

  useEffect(() => {
    setMenuVisibility({ ...defaults, ...savedMenuVisibility });
  }, [savedMenuVisibility]);
  
  // Получаем memberId текущего пользователя для инвалидации кеша
  const currentMemberId = userProfile?.memberId;

  // Форма профиля
  const profileForm = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: userProfile?.user.fullName || "",
      email: userProfile?.user.email || "",
      phone: userProfile?.user.phone || "",
      bio: userProfile?.user.profileData?.bio || "",
    },
  });

  // Форма смены пароля
  const passwordForm = useForm<ChangePasswordFormData>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  // Форма смены логина (через /api/participants/:id)
  const loginForm = useForm<ChangeLoginFormData>({
    resolver: zodResolver(changeLoginSchema),
    defaultValues: {
      login: userProfile?.user?.login || "",
    },
  });

  // Поддерживаем актуальный login в форме смены логина
  useEffect(() => {
    loginForm.reset({ login: userProfile?.user?.login || "" });
  }, [userProfile?.user?.login]);

  const { data: tgStatus, refetch: refetchTgStatus } = useQuery({
    queryKey: ["telegram", "status"],
    queryFn: async () => {
      const res = await client.api.telegram.status.$get();
      if (!res.ok) return { linked: false } as any;
      return await res.json();
    },
  });

  const { data: maxStatus, refetch: refetchMaxStatus } = useQuery({
    queryKey: ["max", "status"],
    queryFn: async () => {
      const res = await client.api.max.status.$get();
      if (!res.ok) return { linked: false } as any;
      return await res.json();
    },
  });

  const linkMutation = useMutation({
    mutationFn: async () => {
      const res = await client.api.telegram.link.$post();
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось создать ссылку привязки Telegram");
      }
      return await res.json();
    },
    onSuccess: async (data: any) => {
      const url = data?.url as string | undefined;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
      }
      toast({
        title: "Привязка Telegram",
        description: "Откроется Telegram. Нажмите Start, чтобы завершить привязку.",
      });
      await refetchTgStatus();
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось привязать Telegram",
        variant: "destructive",
      });
    },
  });

  const linkMaxMutation = useMutation({
    mutationFn: async () => {
      const res = await client.api.max.link.$post();
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось создать ссылку привязки MAX");
      }
      return await res.json();
    },
    onSuccess: async (data: any) => {
      const url = data?.url as string | undefined;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
      }
      toast({
        title: "Привязка MAX",
        description: "Откроется MAX. Нажмите Start, чтобы завершить привязку.",
      });
      await refetchMaxStatus();
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось привязать MAX",
        variant: "destructive",
      });
    },
  });

  const updatePrefsMutation = useMutation({
    mutationFn: async (patch: any) => {
      const res = await client.api.profile["notification-preferences"].$patch({ json: patch });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось сохранить настройки уведомлений");
      }
      return await res.json();
    },
    onSuccess: () => {
      toast({ title: "Настройки сохранены", description: "Уведомления обновлены" });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось сохранить настройки",
        variant: "destructive",
      });
    },
  });

  const { data: childrenData } = useQuery({
    queryKey: ["profile", "children"],
    enabled: role === "Parent",
    queryFn: async () => {
      const res = await client.api.profile.children.$get();
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось получить список детей");
      }
      return (await res.json()) as { items: Array<{ userId: string; name: string; subscribed: boolean }> };
    },
  });

  const applyPrefsPatch = (patch: Partial<NotificationPrefs>) => {
    const prev = prefs;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    updatePrefsMutation.mutate(patch, {
      onError: () => setPrefs(prev),
    });
  };

  const updateMenuVisibilityMutation = useMutation({
    mutationFn: async (patch: MenuVisibilityPrefs) => {
      const res = await client.api.profile["menu-visibility"].$patch({ json: patch });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { error?: string })?.error || "Не удалось сохранить настройки меню");
      }
      return await res.json();
    },
    onSuccess: () => {
      toast({ title: "Настройки сохранены", description: "Видимость разделов меню обновлена" });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось сохранить настройки",
        variant: "destructive",
      });
    },
  });

  const applyMenuVisibilityPatch = (key: MenuVisibilityKey, value: boolean) => {
    const prev = menuVisibility[key];
    const next = { ...menuVisibility, [key]: value };
    setMenuVisibility(next);
    updateMenuVisibilityMutation.mutate({ [key]: value }, {
      onError: () => setMenuVisibility((s) => ({ ...s, [key]: prev })),
    });
  };

  // Мутация для обновления профиля
  const updateProfileMutation = useMutation({
    mutationFn: async (data: ProfileFormData) => {
      const res = await client.api.profile.$patch({
        json: {
          fullName: data.fullName,
          email: data.email || null,
          phone: data.phone || null,
          bio: data.bio,
        },
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось обновить профиль");
      }
      return await res.json();
    },
    onSuccess: () => {
      toast({
        title: "Профиль обновлен",
        description: "Личные данные успешно сохранены",
      });
      
      // Инвалидируем кеш профиля текущего пользователя
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      
      // Инвалидируем список всех участников - это обновит данные во всех местах,
      // где отображаются списки пользователей
      queryClient.invalidateQueries({ 
        queryKey: ["/api/participants"],
      });
      
      // Инвалидируем конкретный профиль участника по memberId (если есть)
      // Это обновит страницу профиля участника, если она открыта
      if (currentMemberId) {
        queryClient.invalidateQueries({ 
          queryKey: ["/api/participants", currentMemberId],
        });
      }
      
      // Также инвалидируем все запросы участников, которые могут использовать
      // различные варианты ключей (на случай, если где-то используется другой формат)
      queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey;
          if (!Array.isArray(key)) return false;
          
          // Инвалидируем все запросы, связанные с участниками
          return (
            key[0] === "/api/participants" ||
            key[0] === "participants" ||
            (key.length > 1 && 
             (key[0] === "/api/participants" || key[0] === "participants") &&
             (key[1] === currentMemberId || key[1] === user?.id))
          );
        },
      });
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось обновить профиль",
        variant: "destructive",
      });
    },
  });

  // Мутация для смены пароля
  const changePasswordMutation = useMutation({
    mutationFn: async (data: ChangePasswordFormData) => {
      const res = await client.api.profile.password.$patch({
        json: {
          currentPassword: data.currentPassword,
          newPassword: data.newPassword,
          confirmPassword: data.confirmPassword,
        },
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось изменить пароль");
      }
      return await res.json();
    },
    onSuccess: () => {
      toast({
        title: "Пароль изменен",
        description: "Ваш пароль был успешно обновлен",
      });
      // Очищаем форму после успешной смены пароля
      passwordForm.reset();
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось изменить пароль",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    toast({
      title: "Настройки сохранены",
      description: "Личные данные успешно обновлены",
    });
    console.log("Personal settings saved");
  };

  const onProfileSubmit = (data: ProfileFormData) => {
    updateProfileMutation.mutate(data);
  };

  const onPasswordSubmit = (data: ChangePasswordFormData) => {
    changePasswordMutation.mutate(data);
  };

  const changeLoginMutation = useMutation({
    mutationFn: async (data: ChangeLoginFormData) => {
      if (!currentMemberId) throw new Error("Не удалось определить участника");
      const res = await client.api.participants[":id"].$put({
        param: { id: currentMemberId },
        json: { login: data.login },
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as any)?.error || "Не удалось изменить логин");
      }
      return await res.json();
    },
    onSuccess: async () => {
      toast({
        title: "Логин изменён",
        description: "Теперь вход в систему будет выполняться по новому логину",
      });
      // Обновляем профиль и участника
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      if (currentMemberId) {
        await queryClient.invalidateQueries({ queryKey: ["/api/participants", currentMemberId] });
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
    },
    onError: (err) => {
      toast({
        title: "Ошибка",
        description: err instanceof Error ? err.message : "Не удалось изменить логин",
        variant: "destructive",
      });
    },
  });

  const onLoginSubmit = (data: ChangeLoginFormData) => {
    changeLoginMutation.mutate(data);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold">Личный профиль</h1>
        <p className="text-muted-foreground text-sm sm:text-base">Управление личными данными и предпочтениями</p>
      </div>

      <Tabs value={selectedSetting} onValueChange={setSelectedSetting}>
        <TabsList className="overflow-x-auto sm:overflow-visible">
          <TabsTrigger value="profile" data-testid="tab-profile">Профиль</TabsTrigger>
          <TabsTrigger value="notifications" data-testid="tab-notifications">Уведомления</TabsTrigger>
          <TabsTrigger value="security" data-testid="tab-security">Безопасность</TabsTrigger>
          <TabsTrigger value="preferences" data-testid="tab-preferences">Интерфейс</TabsTrigger>
        </TabsList>

        <div className="mt-6 space-y-6">
          <TabsContent value="profile" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Личная информация</CardTitle>
                <CardDescription>Редактирование данных профиля</CardDescription>
              </CardHeader>
              <CardContent>
                <Form {...profileForm}>
                  <form onSubmit={profileForm.handleSubmit(onProfileSubmit)} className="space-y-4">
                    <FormField
                      control={profileForm.control}
                      name="fullName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>ФИО</FormLabel>
                          <FormControl>
                            <Input {...field} data-testid="input-profile-name" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField
                        control={profileForm.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Email</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                type="email"
                                value={field.value || ""}
                                onChange={(e) => field.onChange(e.target.value || null)}
                                data-testid="input-profile-email"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={profileForm.control}
                        name="phone"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Телефон</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                value={field.value || ""}
                                onChange={(e) => field.onChange(e.target.value || null)}
                                data-testid="input-profile-phone"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <FormField
                      control={profileForm.control}
                      name="bio"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>О себе</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="Краткая информация о себе"
                              data-testid="input-profile-bio"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="flex justify-end pt-4">
                      <Button
                        type="submit"
                        disabled={updateProfileMutation.isPending}
                        data-testid="button-save-profile"
                      >
                        {updateProfileMutation.isPending ? "Сохранение..." : "Сохранить изменения"}
                      </Button>
                    </div>
                  </form>
                </Form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Telegram</CardTitle>
                <CardDescription>Привяжите Telegram, чтобы получать уведомления от бота</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-4">
                <div className="text-sm text-muted-foreground">
                  Статус: {tgStatus?.linked ? "привязан" : "не привязан"}
                </div>
                <Button
                  onClick={() => linkMutation.mutate()}
                  disabled={linkMutation.isPending}
                  data-testid="button-link-telegram"
                >
                  Привязать Telegram
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>MAX</CardTitle>
                <CardDescription>Привяжите MAX, чтобы получать уведомления от бота</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-4">
                <div className="text-sm text-muted-foreground">
                  Статус: {maxStatus?.linked ? "привязан" : "не привязан"}
                </div>
                <Button
                  onClick={() => linkMaxMutation.mutate()}
                  disabled={linkMaxMutation.isPending}
                  data-testid="button-link-max"
                >
                  Привязать MAX
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Каналы уведомлений</CardTitle>
                <CardDescription>Выберите, как вы хотите получать уведомления</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Email-уведомления скрыты */}
                {/* Push-уведомления скрыты */}
                {/* SMS-уведомления скрыты */}
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Telegram-уведомления</Label>
                    <p className="text-sm text-muted-foreground">Получать уведомления в Telegram (если привязан)</p>
                  </div>
                  <Switch
                    checked={prefs.telegram}
                    onCheckedChange={(v) => applyPrefsPatch({ telegram: v })}
                    data-testid="switch-notification-telegram"
                  />
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>MAX-уведомления</Label>
                    <p className="text-sm text-muted-foreground">Получать уведомления в MAX (если привязан)</p>
                  </div>
                  <Switch
                    defaultChecked={userProfile?.user.profileData?.notificationPreferences?.max ?? true}
                    onCheckedChange={(v) => updatePrefsMutation.mutate({ max: v })}
                    data-testid="switch-notification-max"
                  />
                </div>
                <div className="flex justify-end pt-4">
                  <Button onClick={handleSave} data-testid="button-save-notifications">
                    Сохранить настройки
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Типы уведомлений</CardTitle>
                <CardDescription>Выберите, какие события должны отправлять уведомления</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Напоминания о занятиях</Label>
                    <p className="text-sm text-muted-foreground">До начала</p>
                  </div>
                  <Switch
                    checked={prefs.classReminders}
                    onCheckedChange={(v) => applyPrefsPatch({ classReminders: v })}
                    data-testid="switch-type-class-reminders"
                  />
                </div>
                <Separator />
                {/* Уведомления об оплате скрыты */}
                {/* Уведомления о документах скрыты */}
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Напоминания об отсутствии</Label>
                    <p className="text-sm text-muted-foreground">При пропуске занятия</p>
                  </div>
                  <Switch
                    checked={prefs.absenceReminders}
                    onCheckedChange={(v) => applyPrefsPatch({ absenceReminders: v })}
                    data-testid="switch-type-absence-reminders"
                  />
                </div>
              </CardContent>
            </Card>

            {role === "Parent" && (
              <Card>
                <CardHeader>
                  <CardTitle>Уведомления по детям</CardTitle>
                  <CardDescription>Отметьте, по каким ученикам вы хотите получать автоматические уведомления</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(childrenData?.items ?? []).length === 0 ? (
                    <div className="text-sm text-muted-foreground">Дети не найдены</div>
                  ) : (
                    (childrenData?.items ?? []).map((ch) => (
                      <div key={ch.userId} className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <Label className="truncate">{ch.name}</Label>
                          <p className="text-sm text-muted-foreground">Авто‑уведомления по этому ученику</p>
                        </div>
                        <Switch
                          defaultChecked={ch.subscribed}
                          onCheckedChange={(v) => updatePrefsMutation.mutate({ childNotifications: { [ch.userId]: v } })}
                          data-testid={`switch-child-notifications-${ch.userId}`}
                        />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="security" className="space-y-6">
            {permissions?.participants?.edit && (
              <Card>
                <CardHeader>
                  <CardTitle>Смена логина</CardTitle>
                  <CardDescription>
                    Логин используется для входа в систему.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!currentMemberId ? (
                    <div className="text-muted-foreground text-sm">
                      Не удалось определить ваш профиль участника в текущей организации.
                    </div>
                  ) : (
                    <Form {...loginForm}>
                      <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4">
                        <FormField
                          control={loginForm.control}
                          name="login"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Новый логин</FormLabel>
                              <FormControl>
                                <Input {...field} data-testid="input-change-login" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <div className="flex justify-end pt-2">
                          <Button
                            type="submit"
                            disabled={changeLoginMutation.isPending}
                            data-testid="button-change-login"
                          >
                            {changeLoginMutation.isPending ? "Сохранение..." : "Сменить логин"}
                          </Button>
                        </div>
                      </form>
                    </Form>
                  )}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle>Смена пароля</CardTitle>
                <CardDescription>Управление паролем и безопасностью аккаунта</CardDescription>
              </CardHeader>
              <CardContent>
                {permissions?.participants?.changePassword ? (
                  <Form {...passwordForm}>
                    <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="space-y-4">
                      <FormField
                        control={passwordForm.control}
                        name="currentPassword"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Текущий пароль</FormLabel>
                            <FormControl>
                              <Input {...field} type="password" data-testid="input-current-password" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={passwordForm.control}
                        name="newPassword"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Новый пароль</FormLabel>
                            <FormControl>
                              <Input {...field} type="password" data-testid="input-new-password" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={passwordForm.control}
                        name="confirmPassword"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Подтвердите новый пароль</FormLabel>
                            <FormControl>
                              <Input {...field} type="password" data-testid="input-confirm-password" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <div className="flex justify-end pt-4">
                        <Button
                          type="submit"
                          disabled={changePasswordMutation.isPending}
                          data-testid="button-change-password"
                        >
                          {changePasswordMutation.isPending ? "Изменение..." : "Сменить пароль"}
                        </Button>
                      </div>
                    </form>
                  </Form>
                ) : (
                  <div className="text-muted-foreground text-sm">
                    У вас нет прав на смену пароля. Обратитесь к администратору.
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="preferences" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Интерфейс</CardTitle>
                <CardDescription>Настройки внешнего вида приложения</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Тема оформления</Label>
                    <p className="text-sm text-muted-foreground">Переключение между светлой и темной темой</p>
                  </div>
                  <ThemeToggle />
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Язык интерфейса</Label>
                    <p className="text-sm text-muted-foreground">Выберите язык приложения</p>
                  </div>
                  <Button variant="outline" disabled>Русский</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Видимость разделов в меню</CardTitle>
                <CardDescription>
                  Скрыть или показать разделы в боковой панели. Переключатели отображаются только для разделов, к которым у вас есть доступ.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {MENU_VISIBILITY_OPTIONS.map((option) => (
                  <MenuVisibilityRow
                    key={option.key}
                    option={option}
                    checked={menuVisibility[option.key] !== false}
                    onCheckedChange={(value) => applyMenuVisibilityPatch(option.key, value)}
                    disabled={updateMenuVisibilityMutation.isPending}
                  />
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
