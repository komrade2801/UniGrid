import { useMemo } from "react";
import { useAuth } from "@/contexts/auth-context";
import {
  getEffectivePermissions,
  getDefaultPermissions,
  checkPermission,
  getActiveRoleName,
  type RolePermissions,
} from "@/lib/permissions";

/**
 * Хук для получения эффективных разрешений текущего пользователя
 */
export function usePermissions(): RolePermissions {
  const { userProfile } = useAuth();
  const role = useRole();

  return useMemo(() => {
    // Owner всегда имеет полный доступ (бэкенд уже вернул полные разрешения)
    const permissions = getEffectivePermissions(userProfile);
    if (permissions) {
      return permissions;
    }
    
    // Если нет разрешений, но роль Owner - возвращаем полные
    if (role === "Owner") {
      // Возвращаем полные разрешения для Owner
      return {
        participants: {
          view: true,
          viewStaff: true,
          viewStudents: true,
          viewParents: true,
          create: true,
          createStaff: true,
          createStudents: true,
          createParents: true,
          edit: true,
          editOwnRank: true,
          editLowerRanks: true,
          editHigherRanks: false,
          delete: true,
          deleteOwnRank: false,
          deleteLowerRanks: true,
          changePassword: true,
          changeRole: true,
          viewProfile: true,
        },
        groups: {
          view: true,
          create: true,
          edit: true,
          delete: true,
          archive: true,
          scope: "all",
          canAssignStaff: true,
          canManageStudents: true,
          canManageMaterials: true,
        },
        locations: {
          view: true,
          create: true,
          edit: true,
          delete: true,
          scope: "all",
          canAssignStaff: true,
        },
        finances: {
          viewPayments: true,
          createPayments: true,
          editPayments: true,
          deletePayments: true,
          processPayments: true,
          viewSalaries: true,
          editSalaries: true,
          calculateSalaries: true,
          viewSubscriptions: true,
          createSubscriptions: true,
          editSubscriptions: true,
          deleteSubscriptions: true,
          viewFinancialReports: true,
          viewPLReports: true,
          exportFinancialData: true,
        },
        schedule: {
          view: true,
          edit: true,
          create: true,
          delete: true,
          scope: "all",
          canManageRecurrence: true,
        },
        attendance: {
          view: true,
          mark: true,
          edit: true,
          viewHistory: true,
          exportAttendance: true,
          scope: "all",
        },
        documents: {
          view: true,
          upload: true,
          approve: true,
          reject: true,
          delete: true,
          scope: "all",
        },
        settings: {
          view: true,
          edit: true,
          editOrganization: true,
          manageRoles: true,
          manageMenuVisibility: true,
          manageDashboardWidgets: true,
        },
        reports: {
          view: true,
          viewAttendanceReports: true,
          viewFinancialReports: true,
          viewStudentReports: true,
          viewStaffReports: true,
          exportReports: true,
          scope: "all",
        },
        notifications: {
          view: true,
          manage: true,
          send: true,
        },
        homework: {
          view: true,
          create: true,
          edit: true,
          delete: true,
          grade: true,
          scope: "all",
        },
        statistics: {
          view: true,
          viewOwn: true,
          viewStudents: true,
          viewOrganization: true,
          export: true,
        },
      };
    }
    
    return getDefaultPermissions();
  }, [userProfile, role]);
}

/**
 * Хук для проверки конкретного разрешения
 * @param permissionPath - путь к разрешению в точечной нотации (например, "participants.edit")
 */
export function useCan(permissionPath: string): boolean {
  const permissions = usePermissions();

  return useMemo(() => {
    return checkPermission(permissions, permissionPath);
  }, [permissions, permissionPath]);
}

/**
 * Хук для получения роли текущего пользователя
 */
export function useRole(): string | null {
  const { userProfile } = useAuth();

  return useMemo(() => {
    return getActiveRoleName(userProfile);
  }, [userProfile]);
}

/**
 * Хук для проверки, является ли пользователь определенной ролью
 */
export function useIsRole(roleName: string): boolean {
  const role = useRole();
  return role === roleName;
}

