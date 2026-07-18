import { getDb } from "../db/index.js";

const db = getDb();
import {
  memberLocations,
  organizationMembers,
  roles,
  events,
  activities,
  activityAssignments,
  participantGroupMembers,
  type RolePermissions,
} from "@shared/schema";
import { eq, and, inArray, or, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";

/**
 * Тип с эффективными разрешениями пользователя
 */
export interface MemberWithPermissions {
  id: string;
  userId: string;
  organizationId: string;
  roleId: string | null;
  role: {
    id: string;
    name: string;
    permissionsConfig: RolePermissions | null;
  } | null;
  customPermissionsOverride: Partial<RolePermissions> | null;
  effectivePermissions: RolePermissions;
}

/**
 * Получить memberId по userId и organizationId
 */
export async function getMemberIdByUserAndOrg(
  userId: string,
  organizationId: string
): Promise<string | null> {
  console.log(`[AccessControl] getMemberIdByUserAndOrg - userId: ${userId}, organizationId: ${organizationId}`);
  
  // Сначала проверим, есть ли вообще запись (без проверки isActive)
  const [allMembers] = await db
    .select({ 
      id: organizationMembers.id,
      isActive: organizationMembers.isActive 
    })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.organizationId, organizationId)
      )
    )
    .limit(1);
  
  if (!allMembers) {
    console.log(`[AccessControl] getMemberIdByUserAndOrg - Запись не найдена для userId: ${userId}, organizationId: ${organizationId}`);
    return null;
  }
  
  console.log(`[AccessControl] getMemberIdByUserAndOrg - Найдена запись: id=${allMembers.id}, isActive=${allMembers.isActive}`);
  
  // Теперь проверяем с учетом isActive
  // Используем COALESCE для обработки NULL значений (считаем NULL как true для обратной совместимости)
  const [member] = await db
    .select({ id: organizationMembers.id })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.organizationId, organizationId),
        // isActive = true ИЛИ isActive IS NULL (для обратной совместимости со старыми записями)
        or(
          eq(organizationMembers.isActive, true),
          isNull(organizationMembers.isActive)
        )
      )
    )
    .limit(1);
  
  if (!member) {
    console.log(`[AccessControl] getMemberIdByUserAndOrg - Активная запись не найдена (isActive=false или NULL) для userId: ${userId}, organizationId: ${organizationId}`);
  } else {
    console.log(`[AccessControl] getMemberIdByUserAndOrg - ✅ Активная запись найдена: id=${member.id}`);
  }
  
  return member?.id || null;
}

/**
 * Получить члена организации с его эффективными разрешениями
 * (базовые права роли + переопределения)
 */
export async function getMemberWithPermissions(
  memberId: string
): Promise<MemberWithPermissions | null> {
  console.log(`[AccessControl] getMemberWithPermissions - memberId: ${memberId}`);
  
  const [member] = await db
    .select({
      id: organizationMembers.id,
      userId: organizationMembers.userId,
      organizationId: organizationMembers.organizationId,
      roleId: organizationMembers.roleId,
      customPermissionsOverride: organizationMembers.customPermissionsOverride,
      role: {
        id: roles.id,
        name: roles.name,
        permissionsConfig: roles.permissionsConfig,
      },
    })
    .from(organizationMembers)
    .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
    .where(eq(organizationMembers.id, memberId))
    .limit(1);

  if (!member) {
    console.error(`[AccessControl] getMemberWithPermissions - Member не найден для memberId: ${memberId}`);
    return null;
  }

  console.log(`[AccessControl] getMemberWithPermissions - Member найден: id=${member.id}, role=${member.role?.name}, organizationId=${member.organizationId}`);

  // Owner всегда имеет полный доступ, игнорируем custom_permissions_override
  if (member.role?.name === "Owner") {
    console.log(`[AccessControl] getMemberWithPermissions - Owner обнаружен, возвращаем полные разрешения`);
    // Возвращаем полные разрешения для Owner
    const fullPermissions: RolePermissions = {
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
        editHigherRanks: false, // Owner не может редактировать других Owner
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

    const result: MemberWithPermissions = {
      ...member,
      customPermissionsOverride: (member.customPermissionsOverride as Partial<RolePermissions> | null) || null,
      effectivePermissions: fullPermissions,
    };
    
    console.log(`[AccessControl] getMemberWithPermissions - Owner разрешения для groups:`, JSON.stringify(result.effectivePermissions.groups, null, 2));
    
    return result;
  }

  // Для остальных ролей объединяем базовые права и переопределения
  // Используем глубокое слияние для вложенных объектов
  const basePermissions = (member.role?.permissionsConfig || {}) as RolePermissions;
  const overrides = (member.customPermissionsOverride || {}) as Partial<RolePermissions>;

  const effectivePermissions: RolePermissions = {
    participants:
      basePermissions.participants || overrides.participants
        ? ({
            ...(basePermissions.participants ?? {}),
            ...(overrides.participants ?? {}),
          } as NonNullable<RolePermissions["participants"]>)
        : undefined,
    groups:
      basePermissions.groups || overrides.groups
        ? ({
            ...(basePermissions.groups ?? {}),
            ...(overrides.groups ?? {}),
          } as NonNullable<RolePermissions["groups"]>)
        : undefined,
    locations:
      basePermissions.locations || overrides.locations
        ? ({
            ...(basePermissions.locations ?? {}),
            ...(overrides.locations ?? {}),
          } as NonNullable<RolePermissions["locations"]>)
        : undefined,
    finances:
      basePermissions.finances || overrides.finances
        ? ({
            ...(basePermissions.finances ?? {}),
            ...(overrides.finances ?? {}),
          } as NonNullable<RolePermissions["finances"]>)
        : undefined,
    schedule:
      basePermissions.schedule || overrides.schedule
        ? ({
            ...(basePermissions.schedule ?? {}),
            ...(overrides.schedule ?? {}),
          } as NonNullable<RolePermissions["schedule"]>)
        : undefined,
    attendance:
      basePermissions.attendance || overrides.attendance
        ? ({
            ...(basePermissions.attendance ?? {}),
            ...(overrides.attendance ?? {}),
          } as NonNullable<RolePermissions["attendance"]>)
        : undefined,
    settings:
      basePermissions.settings || overrides.settings
        ? ({
            ...(basePermissions.settings ?? {}),
            ...(overrides.settings ?? {}),
          } as NonNullable<RolePermissions["settings"]>)
        : undefined,
    documents:
      basePermissions.documents || overrides.documents
        ? ({
            ...(basePermissions.documents ?? {}),
            ...(overrides.documents ?? {}),
          } as NonNullable<RolePermissions["documents"]>)
        : undefined,
    reports:
      basePermissions.reports || overrides.reports
        ? ({
            ...(basePermissions.reports ?? {}),
            ...(overrides.reports ?? {}),
          } as NonNullable<RolePermissions["reports"]>)
        : undefined,
    notifications:
      basePermissions.notifications || overrides.notifications
        ? ({
            ...(basePermissions.notifications ?? {}),
            ...(overrides.notifications ?? {}),
          } as NonNullable<RolePermissions["notifications"]>)
        : undefined,
    homework:
      basePermissions.homework || overrides.homework
        ? ({
            ...(basePermissions.homework ?? {}),
            ...(overrides.homework ?? {}),
          } as NonNullable<RolePermissions["homework"]>)
        : undefined,
    statistics:
      basePermissions.statistics || overrides.statistics
        ? ({
            ...(basePermissions.statistics ?? {}),
            ...(overrides.statistics ?? {}),
          } as NonNullable<RolePermissions["statistics"]>)
        : undefined,
  };

  const result: MemberWithPermissions = {
    ...member,
    customPermissionsOverride: (member.customPermissionsOverride as Partial<RolePermissions> | null) || null,
    effectivePermissions,
  };
  
  console.log(`[AccessControl] getMemberWithPermissions - Эффективные разрешения для groups:`, JSON.stringify(result.effectivePermissions.groups, null, 2));
  
  return result;
}

/**
 * Проверить доступ к activity
 */
export async function canAccessActivity(
  memberId: string,
  activityId: string,
  permission: "view" | "create" | "edit" | "delete"
): Promise<boolean> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return false;

  // Owner всегда имеет доступ
  if (member.role?.name === "Owner") return true;

  // Используем permissions для groups
  const perms = member.effectivePermissions.groups;
  if (!perms) return false;

  // Проверяем конкретное разрешение
  if (!perms[permission]) return false;

  // Если scope = all, доступ разрешен
  if (perms.scope === "all") return true;

  // Если scope = assigned_only, проверяем привязку через activityAssignments (direct or via cohort)
  
  // 1. Direct
  const [directAccess] = await db
    .select()
    .from(activityAssignments)
    .where(
      and(
        eq(activityAssignments.activityId, activityId),
        eq(activityAssignments.memberId, memberId)
      )
    )
    .limit(1);
    
  if (directAccess) return true;

  // 2. Via Cohort
  // Find cohorts this member belongs to
  const userCohorts = await db
    .select({ participantGroupId: participantGroupMembers.participantGroupId })
    .from(participantGroupMembers)
    .where(eq(participantGroupMembers.memberId, memberId));
    
  const userCohortIds = userCohorts.map(c => c.participantGroupId);
  
  if (userCohortIds.length === 0) return false;
  
  const [cohortAccess] = await db
    .select()
    .from(activityAssignments)
    .where(
      and(
        eq(activityAssignments.activityId, activityId),
        inArray(activityAssignments.participantGroupId, userCohortIds)
      )
    )
    .limit(1);

  return !!cohortAccess;
}

/**
 * Проверить доступ к когорте (ParticipantGroup)
 */
export async function canAccessCohort(
  memberId: string,
  cohortId: string,
  permission: "view" | "create" | "edit" | "delete"
): Promise<boolean> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return false;

  // Owner всегда имеет доступ
  if (member.role?.name === "Owner") return true;

  // Используем permissions для groups
  const perms = member.effectivePermissions.groups;
  if (!perms) return false;

  if (!perms[permission]) return false;
  if (perms.scope === "all") return true;

  // assigned_only
  const [access] = await db
    .select()
    .from(participantGroupMembers)
    .where(
      and(
        eq(participantGroupMembers.participantGroupId, cohortId),
        eq(participantGroupMembers.memberId, memberId)
      )
    )
    .limit(1);

  return !!access;
}

/**
 * Проверить доступ к локации
 */
export async function canAccessLocation(
  memberId: string,
  locationId: string,
  permission: "view" | "create" | "edit" | "delete"
): Promise<boolean> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return false;

  // Owner всегда имеет доступ
  if (member.role?.name === "Owner") return true;

  const perms = member.effectivePermissions.locations;
  if (!perms) return false;

  // Проверяем конкретное разрешение
  if (!perms[permission]) return false;

  // Если scope = all, доступ разрешен
  if (perms.scope === "all") return true;

  // Если scope = assigned_only, проверяем привязку через member_locations
  const [access] = await db
    .select()
    .from(memberLocations)
    .where(
      and(
        eq(memberLocations.locationId, locationId),
        eq(memberLocations.memberId, memberId)
      )
    )
    .limit(1);

  return !!access;
}

/**
 * Проверить доступ к событию
 */
export async function canAccessEvent(
  memberId: string,
  eventId: string,
  permission: "view" | "edit"
): Promise<boolean> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return false;

  // Owner всегда имеет доступ
  if (member.role?.name === "Owner") return true;

  // Получаем событие
  const [event] = await db
    .select()
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!event) return false;

  // v6.1: Check Activity Access
  if (event.activityId) {
    const activityAccess = await canAccessActivity(memberId, event.activityId, permission === "edit" ? "edit" : "view");
    if (activityAccess) return true;
  }

  // Если событие не привязано к активности, проверяем через event_staff JSONB
  if (event.eventStaff && Array.isArray(event.eventStaff)) {
     const isStaff = (event.eventStaff as any[]).some((s: any) => s.memberId === memberId);
     if (isStaff) return true;
  }

  return false;
}

/**
 * Проверить, может ли пользователь назначать персонал на группы/локации
 */
export async function canAssignStaff(
  memberId: string,
  entityType: "group" | "location"
): Promise<boolean> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return false;

  // Owner всегда может
  if (member.role?.name === "Owner") return true;

  const perms =
    entityType === "group"
      ? member.effectivePermissions.groups
      : member.effectivePermissions.locations;

  return perms?.canAssignStaff || false;
}

/**
 * Получить список ID групп, доступных пользователю
 */
export async function getAccessibleGroupIds(memberId: string): Promise<string[]> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return [];

  const perms = member.effectivePermissions.groups;
  if (!perms?.view) return [];

  // Owner или scope=all видят все группы
  if (member.role?.name === "Owner" || perms.scope === "all") {
    return []; // Пустой массив означает "все"
  }

  // Для assigned_only получаем список через group_staff
  const accessibleGroups = await db
    .select({ groupId: groupStaff.groupId })
    .from(groupStaff)
    .where(eq(groupStaff.staffMemberId, memberId));

  return accessibleGroups.map((g) => g.groupId);
}

/**
 * Получить список ID локаций, доступных пользователю
 */
export async function getAccessibleLocationIds(
  memberId: string
): Promise<string[]> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return [];

  const perms = member.effectivePermissions.locations;
  if (!perms?.view) return [];

  // Owner или scope=all видят все локации
  if (member.role?.name === "Owner" || perms.scope === "all") {
    return []; // Пустой массив означает "все"
  }

  // Для assigned_only получаем список через member_locations
  const accessibleLocations = await db
    .select({ locationId: memberLocations.locationId })
    .from(memberLocations)
    .where(eq(memberLocations.memberId, memberId));

  return accessibleLocations.map((l) => l.locationId);
}
