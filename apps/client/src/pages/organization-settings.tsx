import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/use-permissions";
import { useLocation } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import type { OrganizationSettings } from "@shared/schema";
import {
  PERMISSION_SECTIONS,
  ACTION_COLUMNS,
  getActionKeys,
  getActionValue,
  setActionValue,
  getOtherPermissionKeys,
  getPermissionValue,
  setPermissionValue,
  type PermissionsConfig,
  type ActionColumnId,
} from "@/lib/permission-matrix";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type Organization = {
  id: string;
  name: string;
  settings: OrganizationSettings;
  createdAt: string;
};

type RoleItem = {
  id: string;
  name: string;
  isSystem: boolean;
  isEditable: boolean;
  permissionsConfig: PermissionsConfig;
};

export default function OrganizationSettings() {
  const { toast } = useToast();
  const permissions = usePermissions();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [selectedSetting, setSelectedSetting] = useState<string>("general");

  // Если нет прав на просмотр настроек, редиректим
  if (permissions && !permissions.settings?.view) {
    setLocation("/dashboard");
    return null;
  }

  const canEditOrganization = permissions?.settings?.editOrganization || false;
  const canManageRoles = permissions?.settings?.manageRoles || false;
  const canManageMenu = permissions?.settings?.manageMenuVisibility || false;
  // const canManageDashboard = permissions?.settings?.manageDashboardWidgets || false;

  // Загрузка данных организации
  const { data: organization, isLoading } = useQuery<Organization>({
    queryKey: ["/api/organizations"],
    queryFn: async () => {
      const response = await apiRequest("/api/organizations", { method: "GET" });
      if (!response.ok) {
        throw new Error("Не удалось загрузить данные организации");
      }
      return response.json();
    },
  });

  // Состояние формы для общих настроек
  const [formData, setFormData] = useState({
    name: "",
    timezone: "Europe/Moscow",
    phone: "",
    email: "",
    address: "",
    currency: "RUB",
    workStart: "08:00",
    workEnd: "22:00",
  });

  // Список популярных часовых поясов
  const timezones = [
    { value: "Europe/Moscow", label: "Москва (UTC+3)" },
    { value: "Europe/Kaliningrad", label: "Калининград (UTC+2)" },
    { value: "Europe/Samara", label: "Самара (UTC+4)" },
    { value: "Asia/Yekaterinburg", label: "Екатеринбург (UTC+5)" },
    { value: "Asia/Omsk", label: "Омск (UTC+6)" },
    { value: "Asia/Krasnoyarsk", label: "Красноярск (UTC+7)" },
    { value: "Asia/Irkutsk", label: "Иркутск (UTC+8)" },
    { value: "Asia/Yakutsk", label: "Якутск (UTC+9)" },
    { value: "Asia/Vladivostok", label: "Владивосток (UTC+10)" },
    { value: "Asia/Magadan", label: "Магадан (UTC+11)" },
    { value: "Asia/Kamchatka", label: "Камчатка (UTC+12)" },
  ];

  // Состояние для конфигурации меню
  const [menuConfig, setMenuConfig] = useState({
    calendar: true,
    dashboard: true,
    finances: true,
  });

  // Заполнение формы при загрузке данных
  useEffect(() => {
    if (organization) {
      setFormData({
        name: organization.name || "",
        timezone: organization.settings?.timezone || "Europe/Moscow",
        phone: organization.settings?.phone || "",
        email: organization.settings?.email || "",
        address: organization.settings?.address || "",
        currency: organization.settings?.currency || "RUB",
        workStart: organization.settings?.workingHours?.start || "08:00",
        workEnd: organization.settings?.workingHours?.end || "22:00",
      });
      setMenuConfig({
        calendar: organization.settings?.menuConfig?.calendar ?? true,
        dashboard: organization.settings?.menuConfig?.dashboard ?? true,
        finances: organization.settings?.menuConfig?.finances ?? true,
      });
    }
  }, [organization]);

  // Валидация формы
  const validateForm = (): string | null => {
    if (!formData.name.trim()) {
      return "Название организации обязательно";
    }
    if (!formData.timezone) {
      return "Часовой пояс обязателен";
    }
    if (!formData.workStart) {
      return "Время начала работы обязательно";
    }
    if (!formData.workEnd) {
      return "Время окончания работы обязательно";
    }
    return null;
  };

  // Мутация для сохранения общих настроек
  const saveGeneralMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const validationError = validateForm();
      if (validationError) {
        throw new Error(validationError);
      }

      const response = await apiRequest("/api/organizations", {
        method: "PATCH",
        body: JSON.stringify({
          name: data.name,
          settings: {
            timezone: data.timezone,
            currency: data.currency,
            phone: data.phone || undefined,
            email: data.email || undefined,
            address: data.address || undefined,
            workingHours: {
              start: data.workStart,
              end: data.workEnd,
            },
          },
        }),
      });
      if (!response.ok) {
        const errorData = await response.json();
        const errorMessage = errorData.message || errorData.error || "Не удалось сохранить настройки";
        console.error("Ошибка сохранения настроек:", errorData);
        throw new Error(errorMessage);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations"] });
      toast({
        title: "Настройки сохранены",
        description: "Настройки организации успешно обновлены",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось сохранить настройки",
        variant: "destructive",
      });
    },
  });

  // Мутация для сохранения конфигурации меню
  const saveMenuMutation = useMutation({
    mutationFn: async (config: typeof menuConfig) => {
      const response = await apiRequest("/api/organizations", {
        method: "PATCH",
        body: JSON.stringify({
          settings: {
            menuConfig: config,
          },
        }),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Не удалось сохранить конфигурацию меню");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations"] });
      toast({
        title: "Конфигурация сохранена",
        description: "Конфигурация меню успешно обновлена",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось сохранить конфигурацию",
        variant: "destructive",
      });
    },
  });

  const handleSaveGeneral = () => {
    saveGeneralMutation.mutate(formData);
  };

  const handleSaveMenu = () => {
    saveMenuMutation.mutate(menuConfig);
  };

  // --- Роли и матрица прав ---
  const { data: rolesList = [] } = useQuery<RoleItem[]>({
    queryKey: ["/api/roles"],
    queryFn: async () => {
      const response = await apiRequest("/api/roles", { method: "GET" });
      if (!response.ok) throw new Error("Не удалось загрузить роли");
      return response.json();
    },
    enabled: canManageRoles,
  });

  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [localPermissionsConfig, setLocalPermissionsConfig] = useState<PermissionsConfig>({});

  const selectedRole = useMemo(
    () => rolesList.find((r) => r.id === selectedRoleId) ?? rolesList[0] ?? null,
    [rolesList, selectedRoleId]
  );

  useEffect(() => {
    if (selectedRole) {
      setSelectedRoleId(selectedRole.id);
      setLocalPermissionsConfig(selectedRole.permissionsConfig ?? {});
    } else if (rolesList.length) {
      setSelectedRoleId(rolesList[0].id);
      setLocalPermissionsConfig(rolesList[0].permissionsConfig ?? {});
    }
  }, [selectedRole?.id, rolesList]);

  const updateRoleMutation = useMutation({
    mutationFn: async ({ roleId, permissionsConfig }: { roleId: string; permissionsConfig: PermissionsConfig }) => {
      const response = await apiRequest(`/api/roles/${roleId}`, {
        method: "PATCH",
        body: JSON.stringify({ permissionsConfig }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error ?? "Не удалось сохранить права");
      }
      return response.json();
    },
    onSuccess: (_, { roleId }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/roles"] });
      toast({ title: "Права сохранены", description: "Матрица прав для роли обновлена" });
      setSelectedRoleId(roleId);
    },
    onError: (error: Error) => {
      toast({ title: "Ошибка", description: error.message, variant: "destructive" });
    },
  });

  const handlePermissionChange = (sectionKey: string, permissionKey: string, checked: boolean) => {
    setLocalPermissionsConfig((prev) =>
      setPermissionValue(prev, sectionKey, permissionKey, checked)
    );
  };

  const handleActionChange = (sectionKey: string, actionId: Exclude<ActionColumnId, "other">, checked: boolean) => {
    setLocalPermissionsConfig((prev) =>
      setActionValue(prev, sectionKey, actionId, checked)
    );
  };

  const handleSaveRolePermissions = () => {
    if (!selectedRoleId || !selectedRole?.isEditable) return;
    updateRoleMutation.mutate({ roleId: selectedRoleId, permissionsConfig: localPermissionsConfig });
  };

  const hasRoleChanges =
    selectedRole &&
    JSON.stringify(localPermissionsConfig) !== JSON.stringify(selectedRole.permissionsConfig ?? {});

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Настройки организации</h1>
          <p className="text-muted-foreground text-sm sm:text-base">Загрузка...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold">Настройки организации</h1>
        <p className="text-muted-foreground text-sm sm:text-base">Управление параметрами учебного заведения</p>
      </div>

      <Tabs value={selectedSetting} onValueChange={setSelectedSetting}>
        <TabsList className="overflow-x-auto sm:overflow-visible">
          <TabsTrigger value="general" data-testid="tab-general">Общие</TabsTrigger>
          {canManageRoles && (
            <TabsTrigger value="roles" data-testid="tab-roles">Роли и Сотрудники</TabsTrigger>
          )}
          {/* Конфигурация меню скрыта */}
          {/* {canManageMenu && (
            <TabsTrigger value="menu" data-testid="tab-menu">Конфигурация меню</TabsTrigger>
          )} */}
            {/* Вкладка "Дашборд" скрыта до реализации */}
        </TabsList>

        <div className="mt-6 space-y-6">
          <TabsContent value="general" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Информация о заведении</CardTitle>
                <CardDescription>Основная информация об учебном заведении</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="org-name">
                    Название организации <span className="text-destructive">*</span>
                  </Label>
                  <Input 
                    id="org-name" 
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    disabled={!canEditOrganization}
                    data-testid="input-org-name" 
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="org-timezone">
                    Часовой пояс <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={formData.timezone}
                    onValueChange={(value) => setFormData({ ...formData, timezone: value })}
                    disabled={!canEditOrganization}
                  >
                    <SelectTrigger id="org-timezone" data-testid="select-org-timezone">
                      <SelectValue placeholder="Выберите часовой пояс" />
                    </SelectTrigger>
                    <SelectContent>
                      {timezones.map((tz) => (
                        <SelectItem key={tz.value} value={tz.value}>
                          {tz.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="org-phone">Телефон</Label>
                    <Input 
                      id="org-phone" 
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      disabled={!canEditOrganization}
                      data-testid="input-org-phone" 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="org-email">Email</Label>
                    <Input 
                      id="org-email" 
                      type="email" 
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      disabled={!canEditOrganization}
                      data-testid="input-org-email" 
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="org-address">Адрес</Label>
                  <Input 
                    id="org-address" 
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    disabled={!canEditOrganization}
                    data-testid="input-org-address" 
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="org-currency">Валюта</Label>
                  <Input 
                    id="org-currency" 
                    value={formData.currency}
                    onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                    disabled={!canEditOrganization}
                    data-testid="input-org-currency" 
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Рабочие часы</CardTitle>
                <CardDescription>Режим работы учебного заведения</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="work-start">
                      Начало работы <span className="text-destructive">*</span>
                    </Label>
                    <Input 
                      id="work-start" 
                      type="time" 
                      value={formData.workStart}
                      onChange={(e) => setFormData({ ...formData, workStart: e.target.value })}
                      disabled={!canEditOrganization}
                      data-testid="input-work-start" 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="work-end">
                      Конец работы <span className="text-destructive">*</span>
                    </Label>
                    <Input 
                      id="work-end" 
                      type="time" 
                      value={formData.workEnd}
                      onChange={(e) => setFormData({ ...formData, workEnd: e.target.value })}
                      disabled={!canEditOrganization}
                      data-testid="input-work-end" 
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {canEditOrganization && (
              <div className="flex justify-end">
                <Button 
                  onClick={handleSaveGeneral} 
                  disabled={saveGeneralMutation.isPending}
                  data-testid="button-save-org-settings"
                >
                  {saveGeneralMutation.isPending ? "Сохранение..." : "Сохранить изменения"}
                </Button>
              </div>
            )}
          </TabsContent>

          {canManageRoles && (
            <TabsContent value="roles" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Управление правами доступа</CardTitle>
                  <CardDescription>Матрица прав по разделам для каждой роли. Строки — разделы, столбцы — права.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="space-y-2">
                      <Label>Роль</Label>
                      <Select
                        value={selectedRoleId ?? ""}
                        onValueChange={(id) => {
                          setSelectedRoleId(id);
                          const role = rolesList.find((r) => r.id === id);
                          setLocalPermissionsConfig(role?.permissionsConfig ?? {});
                        }}
                      >
                        <SelectTrigger className="w-[220px]" data-testid="select-role">
                          <SelectValue placeholder="Выберите роль" />
                        </SelectTrigger>
                        <SelectContent>
                          {rolesList.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                              {!r.isEditable && " (только просмотр)"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {selectedRole?.isEditable && hasRoleChanges && (
                      <Button
                        onClick={handleSaveRolePermissions}
                        disabled={updateRoleMutation.isPending}
                        data-testid="button-save-role-permissions"
                      >
                        {updateRoleMutation.isPending ? "Сохранение…" : "Сохранить права"}
                      </Button>
                    )}
                  </div>

                  {selectedRole && (
                    <div className="rounded-md border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="min-w-[160px] sticky left-0 bg-background z-10 border-r">
                              Раздел
                            </TableHead>
                            {ACTION_COLUMNS.map((col) => (
                              <TableHead key={col.id} className="text-center min-w-[100px]">
                                {col.label}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {PERMISSION_SECTIONS.map((section) => (
                            <TableRow key={section.key}>
                              <TableCell className="font-medium sticky left-0 bg-background z-10 border-r">
                                {section.label}
                              </TableCell>
                              {ACTION_COLUMNS.map((actionCol) => {
                                const actionId = actionCol.id;
                                if (actionId === "other") {
                                  const otherKeys = getOtherPermissionKeys(section.key);
                                  if (otherKeys.length === 0) {
                                    return (
                                      <TableCell key={actionId} className="text-center p-1">
                                        <span className="text-muted-foreground">—</span>
                                      </TableCell>
                                    );
                                  }
                                  const checkedCount = otherKeys.filter((p) =>
                                    getPermissionValue(localPermissionsConfig, section.key, p.key)
                                  ).length;
                                  return (
                                    <TableCell key={actionId} className="text-center p-1">
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-8"
                                            disabled={!selectedRole.isEditable}
                                            data-testid={`permission-other-${section.key}`}
                                          >
                                            {checkedCount > 0 ? `${checkedCount} из ${otherKeys.length}` : "Особые"}
                                          </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-56 p-3" align="end">
                                          <div className="space-y-2">
                                            <p className="text-sm font-medium text-muted-foreground">
                                              {section.label}
                                            </p>
                                            {otherKeys.map((p) => (
                                              <div
                                                key={p.key}
                                                className="flex items-center space-x-2"
                                              >
                                                <Checkbox
                                                  id={`other-${section.key}-${p.key}`}
                                                  checked={getPermissionValue(
                                                    localPermissionsConfig,
                                                    section.key,
                                                    p.key
                                                  )}
                                                  onCheckedChange={(checked) =>
                                                    handlePermissionChange(
                                                      section.key,
                                                      p.key,
                                                      checked === true
                                                    )
                                                  }
                                                  disabled={!selectedRole.isEditable}
                                                  data-testid={`permission-${section.key}-${p.key}`}
                                                />
                                                <label
                                                  htmlFor={`other-${section.key}-${p.key}`}
                                                  className="text-sm cursor-pointer"
                                                >
                                                  {p.label}
                                                </label>
                                              </div>
                                            ))}
                                          </div>
                                        </PopoverContent>
                                      </Popover>
                                    </TableCell>
                                  );
                                }

                                // Для "Участники" + "Редактирование" показываем раздельно 3 права
                                // (иначе Owner/Admin выглядят как "нет редактирования", т.к. editOwnRank=false по умолчанию)
                                if (section.key === "participants" && actionId === "edit") {
                                  const editKeys = [
                                    { key: "editOwnRank", label: "Своя роль" },
                                    { key: "editLowerRanks", label: "Ниже по роли" },
                                  ] as const;

                                  const checkedCount = editKeys.filter((p) =>
                                    getPermissionValue(localPermissionsConfig, section.key, p.key)
                                  ).length;

                                  return (
                                    <TableCell key={actionId} className="text-center p-1">
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-8"
                                            disabled={!selectedRole.isEditable}
                                            data-testid={`permission-edit-${section.key}`}
                                          >
                                            {`${checkedCount} из ${editKeys.length}`}
                                          </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-64 p-3" align="end">
                                          <div className="space-y-2">
                                            <p className="text-sm font-medium text-muted-foreground">
                                              {section.label} · {actionCol.label}
                                            </p>
                                            {editKeys.map((p) => (
                                              <div key={p.key} className="flex items-center space-x-2">
                                                <Checkbox
                                                  id={`edit-${section.key}-${p.key}`}
                                                  checked={getPermissionValue(
                                                    localPermissionsConfig,
                                                    section.key,
                                                    p.key
                                                  )}
                                                  onCheckedChange={(checked) => {
                                                    const next = checked === true;

                                                    // 1) Обновляем конкретный флаг (editOwnRank / editLowerRanks)
                                                    handlePermissionChange(section.key, p.key, next);

                                                    // 2) Автоматически синхронизируем "edit" как базовый флаг:
                                                    // если включён хоть один из под-флагов — edit=true, иначе edit=false
                                                    const nextEditOwnRank = p.key === "editOwnRank"
                                                      ? next
                                                      : getPermissionValue(localPermissionsConfig, section.key, "editOwnRank");
                                                    const nextEditLowerRanks = p.key === "editLowerRanks"
                                                      ? next
                                                      : getPermissionValue(localPermissionsConfig, section.key, "editLowerRanks");

                                                    const shouldEnableEdit = nextEditOwnRank || nextEditLowerRanks;
                                                    handlePermissionChange(section.key, "edit", shouldEnableEdit);
                                                  }}
                                                  disabled={!selectedRole.isEditable}
                                                  data-testid={`permission-${section.key}-${p.key}`}
                                                />
                                                <label
                                                  htmlFor={`edit-${section.key}-${p.key}`}
                                                  className="text-sm cursor-pointer"
                                                >
                                                  {p.label}
                                                </label>
                                              </div>
                                            ))}
                                          </div>
                                        </PopoverContent>
                                      </Popover>
                                    </TableCell>
                                  );
                                }

                                const keys = getActionKeys(section.key, actionId);
                                if (keys.length === 0) {
                                  return (
                                    <TableCell key={actionId} className="text-center p-1">
                                      <span className="text-muted-foreground">—</span>
                                    </TableCell>
                                  );
                                }
                                return (
                                  <TableCell key={actionId} className="text-center p-1">
                                    <div className="flex justify-center">
                                      <Checkbox
                                        checked={getActionValue(
                                          localPermissionsConfig,
                                          section.key,
                                          actionId
                                        )}
                                        onCheckedChange={(checked) =>
                                          handleActionChange(
                                            section.key,
                                            actionId,
                                            checked === true
                                          )
                                        }
                                        disabled={!selectedRole.isEditable}
                                        data-testid={`permission-${section.key}-${actionId}`}
                                      />
                                    </div>
                                  </TableCell>
                                );
                              })}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}

                  {rolesList.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      Нет доступных ролей для настройки
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {/* Конфигурация меню скрыта */}
          {/* {canManageMenu && (
            <TabsContent value="menu" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Конфигурация меню</CardTitle>
                  <CardDescription>Скрытие разделов меню для разных ролей</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Label>Календарь</Label>
                    <Switch 
                      checked={menuConfig.calendar}
                      onCheckedChange={(checked) => setMenuConfig({ ...menuConfig, calendar: checked })}
                      data-testid="switch-menu-calendar" 
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between">
                    <Label>Дашборд</Label>
                    <Switch 
                      checked={menuConfig.dashboard}
                      onCheckedChange={(checked) => setMenuConfig({ ...menuConfig, dashboard: checked })}
                      data-testid="switch-menu-dashboard" 
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between">
                    <Label>Финансы</Label>
                    <Switch 
                      checked={menuConfig.finances}
                      onCheckedChange={(checked) => setMenuConfig({ ...menuConfig, finances: checked })}
                      data-testid="switch-menu-finances" 
                    />
                  </div>
                  <div className="flex justify-end pt-4">
                    <Button 
                      onClick={handleSaveMenu}
                      disabled={saveMenuMutation.isPending}
                    >
                      {saveMenuMutation.isPending ? "Сохранение..." : "Сохранить конфигурацию"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )} */}

          {/* Вкладка "Дашборд" скрыта до реализации */}
        </div>
      </Tabs>
    </div>
  );
}
