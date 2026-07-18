/**
 * Ключи и настройки видимости разделов в навигации (RBAC).
 * Переключатели в настройках «Интерфейс» показываются только при наличии права на просмотр раздела.
 */

export const MENU_VISIBILITY_KEYS = [
  "calendar",
  "dashboard",
  "events",
  "cohorts",
  "activities",
  "attendanceHistory",
  "users",
  "locations",
  "notifications",
  "trainerStudents",
  "schedule",
  "organizationSettings",
] as const;

export type MenuVisibilityKey = (typeof MENU_VISIBILITY_KEYS)[number];

export type MenuVisibilityRoleFilter = "trainer" | "parent" | "student";

export interface MenuVisibilityOption {
  key: MenuVisibilityKey;
  label: string;
  /** Если не указано — раздел доступен всем (например, Календарь); переключатель показывается всем */
  permission?: string;
  /** Переключатель показывается только для этих ролей. Для владельца и администратора скрыт, если не в списке. */
  showOnlyForRoles?: MenuVisibilityRoleFilter[];
  /** Скрыть переключатель для этих ролей (например, у родителя доступ только к календарю и расписанию ребёнка). */
  hideForRoles?: MenuVisibilityRoleFilter[];
}

/** Опции для переключателей видимости в настройках «Интерфейс» */
export const MENU_VISIBILITY_OPTIONS: MenuVisibilityOption[] = [
  { key: "calendar", label: "Календарь" },
  { key: "dashboard", label: "Дашборд", permission: "dashboard.view", hideForRoles: ["parent", "student"] },
  { key: "events", label: "События", permission: "schedule.view", hideForRoles: ["parent", "student"] },
  { key: "cohorts", label: "Учебные группы", permission: "groups.view", hideForRoles: ["parent", "student"] },
  { key: "activities", label: "Тренировки", permission: "groups.view", hideForRoles: ["parent", "student"] },
  { key: "attendanceHistory", label: "История посещаемости", permission: "attendance.viewHistory", hideForRoles: ["parent", "student"] },
  { key: "users", label: "Пользователи", permission: "participants.viewProfile", hideForRoles: ["parent", "student"] },
  { key: "locations", label: "Локации", permission: "locations.view", hideForRoles: ["parent", "student"] },
  { key: "notifications", label: "Уведомления", permission: "notifications.send", hideForRoles: ["parent", "student"] },
  { key: "trainerStudents", label: "Мои ученики", permission: "participants.viewStudents", showOnlyForRoles: ["trainer"] },
  { key: "schedule", label: "Расписание", permission: "schedule.view", showOnlyForRoles: ["trainer", "parent", "student"] },
  { key: "organizationSettings", label: "Настройки школы", permission: "settings.view", hideForRoles: ["parent", "student"] },
];

export type MenuVisibilityPrefs = Partial<Record<MenuVisibilityKey, boolean>>;

/** Значение по умолчанию — показывать раздел (true), если не задано иное */
export function getMenuVisibilityDefault(): Record<MenuVisibilityKey, boolean> {
  return MENU_VISIBILITY_KEYS.reduce(
    (acc, key) => {
      acc[key] = true;
      return acc;
    },
    {} as Record<MenuVisibilityKey, boolean>
  );
}
