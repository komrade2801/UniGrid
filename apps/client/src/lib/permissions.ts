import type { UserProfileResponse } from "../../../server/src/modules/auth/dto";
import type { RolePermissions } from "@shared/schema";

/**
 * Иерархия ролей (чем выше число, тем выше ранг)
 */
export const ROLE_HIERARCHY = {
  Owner: 5,
  Admin: 4,
  Trainer: 3,
  Parent: 2,
  Student: 1,
} as const;

export type RoleName = keyof typeof ROLE_HIERARCHY;

/**
 * Получить уровень роли
 */
export function getRoleLevel(roleName: string | null | undefined): number {
  if (!roleName) return 0;
  return ROLE_HIERARCHY[roleName as RoleName] || 0;
}

/**
 * Проверить, может ли текущий пользователь редактировать целевого пользователя
 * Нельзя редактировать пользователей своего ранга или выше
 */
export function canEditUser(
  currentUser: { roleName: string | null; userId: string },
  targetUser: { role: string; userId: string }
): boolean {
  // Нельзя редактировать самого себя через эту функцию (для этого есть отдельная проверка)
  if (currentUser.userId === targetUser.userId) {
    return false;
  }

  const currentLevel = getRoleLevel(currentUser.roleName);
  const targetLevel = getRoleLevel(targetUser.role);

  // Нельзя редактировать пользователей своего уровня или выше
  return currentLevel > targetLevel;
}

/**
 * Получить разрешения пользователя из профиля
 */
export function getEffectivePermissions(
  userProfile: UserProfileResponse | null
): RolePermissions | null {
  return userProfile?.effectivePermissions || null;
}

/**
 * Получить роль пользователя из активной организации
 */
export function getActiveRoleName(
  userProfile: UserProfileResponse | null
): string | null {
  if (!userProfile?.organizations || userProfile.organizations.length === 0) {
    return null;
  }
  
  // Ищем активную организацию (первую с isActive)
  const activeOrg = userProfile.organizations.find((org) => org.isActive);
  return activeOrg?.roleName || userProfile.organizations[0]?.roleName || null;
}

/**
 * Проверить конкретное разрешение
 * Поддерживает точечную нотацию: "participants.edit", "finances.viewPayments"
 */
export function checkPermission(
  permissions: RolePermissions | null,
  permissionPath: string
): boolean {
  if (!permissions) return false;

  const parts = permissionPath.split(".");
  let current: any = permissions;

  for (const part of parts) {
    if (current === null || current === undefined) return false;
    current = current[part];
  }

  return Boolean(current);
}

/**
 * Получить разрешения по умолчанию (все false)
 */
export function getDefaultPermissions(): RolePermissions {
  return {
    participants: {
      view: false,
      viewStaff: false,
      viewStudents: false,
      viewParents: false,
      create: false,
      createStaff: false,
      createStudents: false,
      createParents: false,
      edit: false,
      editOwnRank: false,
      editLowerRanks: false,
      editHigherRanks: false,
      delete: false,
      deleteOwnRank: false,
      deleteLowerRanks: false,
      changePassword: false,
      changeRole: false,
      viewProfile: true,
    },
    groups: {
      view: false,
      create: false,
      edit: false,
      delete: false,
      archive: false,
      scope: "assigned_only",
      canAssignStaff: false,
      canManageStudents: false,
      canManageMaterials: false,
    },
    locations: {
      view: true,
      create: false,
      edit: false,
      delete: false,
      scope: "assigned_only",
      canAssignStaff: false,
    },
    finances: {
      viewPayments: false,
      createPayments: false,
      editPayments: false,
      deletePayments: false,
      processPayments: false,
      viewSalaries: false,
      editSalaries: false,
      calculateSalaries: false,
      viewSubscriptions: false,
      createSubscriptions: false,
      editSubscriptions: false,
      deleteSubscriptions: false,
      viewFinancialReports: false,
      viewPLReports: false,
      exportFinancialData: false,
    },
    schedule: {
      view: true,
      edit: false,
      create: false,
      delete: false,
      scope: "assigned_only",
      canManageRecurrence: false,
    },
    attendance: {
      view: false,
      mark: false,
      edit: false,
      viewHistory: false,
      exportAttendance: false,
      scope: "assigned_only",
    },
    documents: {
      view: false,
      upload: false,
      approve: false,
      reject: false,
      delete: false,
      scope: "own",
    },
    settings: {
      view: false,
      edit: false,
      editOrganization: false,
      manageRoles: false,
      manageMenuVisibility: false,
      manageDashboardWidgets: false,
    },
    reports: {
      view: false,
      viewAttendanceReports: false,
      viewFinancialReports: false,
      viewStudentReports: false,
      viewStaffReports: false,
      exportReports: false,
      scope: "own",
    },
    notifications: {
      view: true,
      manage: false,
      send: false,
    },
    homework: {
      view: false,
      create: false,
      edit: false,
      delete: false,
      grade: false,
      scope: "own",
    },
    statistics: {
      view: false,
      viewOwn: true,
      viewStudents: false,
      viewOrganization: false,
      export: false,
    },
  };
}

