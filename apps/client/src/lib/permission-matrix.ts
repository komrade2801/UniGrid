/**
 * Структура разделов и прав для матрицы прав доступа.
 * Строки — разделы, столбцы — права внутри раздела.
 */

export type PermissionDef = { key: string; label: string };

export type SectionDef = {
  key: string;
  label: string;
  permissions: PermissionDef[];
};

/** Разделы и их права (соответствуют permissionsConfig в БД и seed) */
export const PERMISSION_SECTIONS: SectionDef[] = [
  {
    key: "participants",
    label: "Участники",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "viewStaff", label: "Персонал" },
      { key: "viewStudents", label: "Ученики" },
      { key: "viewParents", label: "Родители" },
      { key: "create", label: "Создание" },
      { key: "createStaff", label: "Созд. персонала" },
      { key: "createStudents", label: "Созд. учеников" },
      { key: "createParents", label: "Созд. родителей" },
      { key: "edit", label: "Редактирование" },
      { key: "editOwnRank", label: "Своя роль" },
      { key: "editLowerRanks", label: "Ниже по роли" },
      { key: "delete", label: "Удаление" },
      { key: "changePassword", label: "Смена пароля" },
      { key: "changeRole", label: "Смена роли" },
      { key: "viewProfile", label: "Профиль" },
    ],
  },
  {
    key: "groups",
    label: "Группы / Секции",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "create", label: "Создание" },
      { key: "edit", label: "Редактирование" },
      { key: "delete", label: "Удаление" },
      { key: "archive", label: "Архивация" },
      { key: "canAssignStaff", label: "Назначение персонала" },
      { key: "canManageStudents", label: "Управление учениками" },
      { key: "canManageMaterials", label: "Материалы" },
    ],
  },
  {
    key: "locations",
    label: "Локации",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "create", label: "Создание" },
      { key: "edit", label: "Редактирование" },
      { key: "delete", label: "Удаление" },
      { key: "canAssignStaff", label: "Назначение персонала" },
    ],
  },
  {
    key: "finances",
    label: "Финансы",
    permissions: [
      { key: "viewPayments", label: "Платежи (просмотр)" },
      { key: "createPayments", label: "Платежи (создание)" },
      { key: "editPayments", label: "Платежи (редакт.)" },
      { key: "deletePayments", label: "Платежи (удаление)" },
      { key: "processPayments", label: "Проведение платежей" },
      { key: "viewSalaries", label: "Зарплаты (просмотр)" },
      { key: "editSalaries", label: "Зарплаты (редакт.)" },
      { key: "calculateSalaries", label: "Расчёт зарплат" },
      { key: "viewSubscriptions", label: "Подписки (просмотр)" },
      { key: "createSubscriptions", label: "Подписки (создание)" },
      { key: "editSubscriptions", label: "Подписки (редакт.)" },
      { key: "deleteSubscriptions", label: "Подписки (удаление)" },
      { key: "viewFinancialReports", label: "Фин. отчёты" },
      { key: "viewPLReports", label: "P&L отчёты" },
      { key: "exportFinancialData", label: "Экспорт" },
    ],
  },
  {
    key: "schedule",
    label: "Расписание / События",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "create", label: "Создание" },
      { key: "edit", label: "Редактирование" },
      { key: "delete", label: "Удаление" },
      { key: "canManageRecurrence", label: "Повторения" },
    ],
  },
  {
    key: "attendance",
    label: "Посещаемость",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "mark", label: "Отметка" },
      { key: "edit", label: "Редактирование" },
      { key: "viewHistory", label: "История" },
      { key: "exportAttendance", label: "Экспорт" },
    ],
  },
  {
    key: "documents",
    label: "Документы",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "upload", label: "Загрузка" },
      { key: "approve", label: "Одобрение" },
      { key: "reject", label: "Отклонение" },
      { key: "delete", label: "Удаление" },
    ],
  },
  {
    key: "settings",
    label: "Настройки",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "edit", label: "Редактирование" },
      { key: "editOrganization", label: "Организация" },
      { key: "manageRoles", label: "Роли и права" },
      { key: "manageMenuVisibility", label: "Видимость меню" },
      { key: "manageDashboardWidgets", label: "Виджеты дашборда" },
    ],
  },
  {
    key: "reports",
    label: "Отчёты",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "viewAttendanceReports", label: "Посещаемость" },
      { key: "viewFinancialReports", label: "Финансы" },
      { key: "viewStudentReports", label: "Ученики" },
      { key: "viewStaffReports", label: "Персонал" },
      { key: "exportReports", label: "Экспорт" },
    ],
  },
  {
    key: "notifications",
    label: "Уведомления",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "manage", label: "Управление" },
      { key: "send", label: "Отправка" },
    ],
  },
  {
    key: "homework",
    label: "Домашние задания",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "create", label: "Создание" },
      { key: "edit", label: "Редактирование" },
      { key: "delete", label: "Удаление" },
      { key: "grade", label: "Оценка" },
    ],
  },
  {
    key: "statistics",
    label: "Статистика",
    permissions: [
      { key: "view", label: "Просмотр" },
      { key: "viewOwn", label: "Своя" },
      { key: "viewStudents", label: "Ученики" },
      { key: "viewOrganization", label: "Организация" },
      { key: "export", label: "Экспорт" },
    ],
  },
];

export type PermissionsConfig = Record<string, Record<string, boolean | string>>;

// --- Вариант A: фиксированные столбцы по типу действия ---

export type ActionColumnId = "view" | "create" | "edit" | "delete" | "export" | "archive" | "other";

export const ACTION_COLUMNS: { id: ActionColumnId; label: string }[] = [
  { id: "view", label: "Просмотр" },
  { id: "create", label: "Создание" },
  { id: "edit", label: "Редактирование" },
  { id: "delete", label: "Удаление" },
  { id: "export", label: "Экспорт" },
  { id: "archive", label: "Архивация" },
  { id: "other", label: "Особые" },
];

/** Маппинг: раздел → тип действия → ключи прав в БД */
export const SECTION_ACTION_KEYS: Record<
  string,
  Partial<Record<ActionColumnId, string[]>>
> = {
  participants: {
    view: ["view", "viewStaff", "viewStudents", "viewParents", "viewProfile"],
    create: ["create", "createStaff", "createStudents", "createParents"],
    edit: ["edit", "editOwnRank", "editLowerRanks"],
    delete: ["delete"],
    other: ["changePassword", "changeRole"],
  },
  groups: {
    view: ["view"],
    create: ["create"],
    edit: ["edit"],
    delete: ["delete"],
    archive: ["archive"],
    other: ["canAssignStaff", "canManageStudents", "canManageMaterials"],
  },
  locations: {
    view: ["view"],
    create: ["create"],
    edit: ["edit"],
    delete: ["delete"],
    other: ["canAssignStaff"],
  },
  finances: {
    view: ["viewPayments", "viewSalaries", "viewSubscriptions", "viewFinancialReports", "viewPLReports"],
    create: ["createPayments", "createSubscriptions"],
    edit: ["editPayments", "editSalaries", "editSubscriptions"],
    delete: ["deletePayments", "deleteSubscriptions"],
    export: ["exportFinancialData"],
    other: ["processPayments", "calculateSalaries"],
  },
  schedule: {
    view: ["view"],
    create: ["create"],
    edit: ["edit"],
    delete: ["delete"],
    other: ["canManageRecurrence"],
  },
  attendance: {
    view: ["view", "viewHistory"],
    edit: ["edit"],
    export: ["exportAttendance"],
    other: ["mark"],
  },
  documents: {
    view: ["view"],
    create: ["upload"],
    edit: [],
    delete: ["delete"],
    other: ["approve", "reject"],
  },
  settings: {
    view: ["view"],
    edit: ["edit"],
    other: ["editOrganization", "manageRoles", "manageMenuVisibility", "manageDashboardWidgets"],
  },
  reports: {
    view: ["view", "viewAttendanceReports", "viewFinancialReports", "viewStudentReports", "viewStaffReports"],
    export: ["exportReports"],
  },
  notifications: {
    view: ["view"],
    other: ["manage", "send"],
  },
  homework: {
    view: ["view"],
    create: ["create"],
    edit: ["edit"],
    delete: ["delete"],
    other: ["grade"],
  },
  statistics: {
    view: ["view", "viewOwn", "viewStudents", "viewOrganization"],
    export: ["export"],
  },
};

/** Подписи для прав в колонке «Особые» (раздел → ключ → подпись) */
export const OTHER_PERMISSION_LABELS: Record<string, Record<string, string>> = {
  participants: { changePassword: "Смена пароля", changeRole: "Смена роли" },
  groups: { canAssignStaff: "Назначение персонала", canManageStudents: "Управление учениками", canManageMaterials: "Материалы" },
  locations: { canAssignStaff: "Назначение персонала" },
  finances: { processPayments: "Проведение платежей", calculateSalaries: "Расчёт зарплат" },
  schedule: { canManageRecurrence: "Повторения" },
  attendance: { mark: "Отметка" },
  documents: { upload: "Загрузка", approve: "Одобрение", reject: "Отклонение" },
  settings: { editOrganization: "Организация", manageRoles: "Роли и права", manageMenuVisibility: "Видимость меню", manageDashboardWidgets: "Виджеты дашборда" },
  reports: {},
  notifications: { manage: "Управление", send: "Отправка" },
  homework: { grade: "Оценка" },
  statistics: {},
};

/** Ключи прав для колонки «Особые» по разделам */
export function getOtherPermissionKeys(sectionKey: string): { key: string; label: string }[] {
  const keys = SECTION_ACTION_KEYS[sectionKey]?.other ?? [];
  const labels = OTHER_PERMISSION_LABELS[sectionKey] ?? {};
  return keys.map((key) => ({ key, label: labels[key] ?? key }));
}

/** Получить ключи прав для типа действия в разделе */
export function getActionKeys(sectionKey: string, actionId: ActionColumnId): string[] {
  const keys = SECTION_ACTION_KEYS[sectionKey]?.[actionId];
  return keys ?? [];
}

/** Значение типа действия: true, если все соответствующие ключи включены */
export function getActionValue(
  config: PermissionsConfig | null | undefined,
  sectionKey: string,
  actionId: ActionColumnId
): boolean {
  const keys = getActionKeys(sectionKey, actionId);
  if (keys.length === 0) return false;
  return keys.every((k) => getPermissionValue(config, sectionKey, k));
}

/** Установить все ключи типа действия в значение value */
export function setActionValue(
  config: PermissionsConfig,
  sectionKey: string,
  actionId: ActionColumnId,
  value: boolean
): PermissionsConfig {
  const keys = getActionKeys(sectionKey, actionId);
  let next = config;
  for (const k of keys) {
    next = setPermissionValue(next, sectionKey, k, value);
  }
  return next;
}

/** Получить значение права из permissionsConfig */
export function getPermissionValue(
  config: PermissionsConfig | null | undefined,
  sectionKey: string,
  permissionKey: string
): boolean {
  const section = config?.[sectionKey];
  if (!section || typeof section !== "object") return false;
  const value = section[permissionKey];
  return value === true || value === "all";
}

/** Установить значение права (иммутабельно) */
export function setPermissionValue(
  config: PermissionsConfig,
  sectionKey: string,
  permissionKey: string,
  value: boolean
): PermissionsConfig {
  const section = { ...(config[sectionKey] as Record<string, unknown>) };
  if (value) {
    section[permissionKey] = true;
  } else {
    delete section[permissionKey];
  }
  return { ...config, [sectionKey]: section };
}
