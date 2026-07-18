import { getDb } from "../db/index.js";

const db = getDb();
import { 
  locations, 
  events, 
  memberLocations,
  activities,
  activityAssignments,
  participantGroupMembers,
  participantGroups,
  userRelationships,
  organizationMembers,
  users,
  attendance
} from "@shared/schema";
import { eq, and, or, inArray, type SQL } from "drizzle-orm";
import { getMemberWithPermissions } from "./access-control.js";

/**
 * Применить scope-based фильтрацию для Когорт (ParticipantGroups)
 */
export async function applyCohortScopeFilter(
  memberId: string,
  organizationId: string
): Promise<SQL | undefined> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return undefined;

  // Use 'groups' permission for now (legacy compatibility)
  const perms = member.effectivePermissions.groups;
  if (!perms?.view) return undefined;

  if (member.role?.name === "Owner" || perms.scope === "all") {
    return eq(participantGroups.organizationId, organizationId);
  }

  // scope=assigned_only
  const assignedCohorts = await db
    .select({ participantGroupId: participantGroupMembers.participantGroupId })
    .from(participantGroupMembers)
    .where(eq(participantGroupMembers.memberId, memberId));

  const cohortIds = assignedCohorts.map(c => c.participantGroupId);

  if (cohortIds.length === 0) {
    return eq(participantGroups.id, "00000000-0000-0000-0000-000000000000");
  }

  return and(
    eq(participantGroups.organizationId, organizationId),
    inArray(participantGroups.id, cohortIds)
  );
}

/**
 * Применить scope-based фильтрацию для Activities
 */
export async function applyActivityScopeFilter(
  memberId: string,
  organizationId: string
): Promise<SQL | undefined> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return undefined;

  // Используем права groups для activities пока что
  const perms = member.effectivePermissions.groups;
  if (!perms?.view) return undefined;

  // Owner или scope=all - без фильтрации
  if (member.role?.name === "Owner" || perms.scope === "all") {
    return eq(activities.organizationId, organizationId);
  }

  // scope=assigned_only
  // 1. Прямые назначения
  const directAssignments = await db
    .select({ activityId: activityAssignments.activityId })
    .from(activityAssignments)
    .where(eq(activityAssignments.memberId, memberId));

  // 2. Назначения через когорты
  const cohortAssignments = await db
    .select({ activityId: activityAssignments.activityId })
    .from(activityAssignments)
    .innerJoin(
      participantGroupMembers, 
      eq(activityAssignments.participantGroupId, participantGroupMembers.participantGroupId)
    )
    .where(eq(participantGroupMembers.memberId, memberId));

  const activityIds = [
    ...directAssignments.map(a => a.activityId),
    ...cohortAssignments.map(a => a.activityId)
  ];
  
  const uniqueActivityIds = [...new Set(activityIds)];

  if (uniqueActivityIds.length === 0) {
    return eq(activities.id, "00000000-0000-0000-0000-000000000000");
  }

  return and(
    eq(activities.organizationId, organizationId),
    inArray(activities.id, uniqueActivityIds)
  );
}

/**
 * Применить scope-based фильтрацию для локаций
 */
export async function applyLocationScopeFilter(
  memberId: string,
  organizationId: string
): Promise<SQL | undefined> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return undefined;

  const perms = member.effectivePermissions.locations;
  if (!perms?.view) return undefined;

  // Owner или scope=all - без фильтрации
  if (member.role?.name === "Owner" || perms.scope === "all") {
    return eq(locations.organizationId, organizationId);
  }

  // scope=assigned_only - только назначенные локации
  const assignedLocations = await db
    .select({ locationId: memberLocations.locationId })
    .from(memberLocations)
    .where(eq(memberLocations.memberId, memberId));

  const locationIds = assignedLocations.map((l) => l.locationId);

  if (locationIds.length === 0) {
    return eq(locations.id, "00000000-0000-0000-0000-000000000000");
  }

  return and(
    eq(locations.organizationId, organizationId),
    inArray(locations.id, locationIds)
  );
}

/**
 * Применить scope-based фильтрацию для событий
 * События фильтруются через их привязку к группам или активностям
 */
export async function applyEventScopeFilter(
  memberId: string,
  organizationId: string
): Promise<SQL | undefined> {
  const member = await getMemberWithPermissions(memberId);
  if (!member) return undefined;

  const perms = member.effectivePermissions.schedule;
  if (!perms?.view) return undefined;

  // Owner или scope=all - без фильтрации
  if (member.role?.name === "Owner" || perms.scope === "all") {
    return eq(events.organizationId, organizationId);
  }

  // scope=assigned_only
  
  // Получаем доступные Activities
  const directAssignments = await db
    .select({ activityId: activityAssignments.activityId })
    .from(activityAssignments)
    .where(eq(activityAssignments.memberId, memberId));

  const cohortAssignments = await db
    .select({ activityId: activityAssignments.activityId })
    .from(activityAssignments)
    .innerJoin(
      participantGroupMembers, 
      eq(activityAssignments.participantGroupId, participantGroupMembers.participantGroupId)
    )
    .where(eq(participantGroupMembers.memberId, memberId));

  let activityIds = [
    ...directAssignments.map(a => a.activityId),
    ...cohortAssignments.map(a => a.activityId)
  ];

  // 3. Если пользователь - Parent, получаем события через детей
  let childMemberIds: string[] = [];
  if (member.role?.name === "Parent" && member.userId) {
    // Найти детей родителя через userRelationships
    const children = await db
      .select({ childId: userRelationships.childId })
      .from(userRelationships)
      .where(eq(userRelationships.parentId, member.userId));
    
    if (children.length > 0) {
      const childUserIds = children.map(c => c.childId);
      
      // Найти memberId детей в текущей организации
      const childMembers = await db
        .select({ memberId: organizationMembers.id })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, organizationId),
            inArray(organizationMembers.userId, childUserIds)
          )
        );
      
      childMemberIds = childMembers.map(m => m.memberId);
      
      if (childMemberIds.length > 0) {
        // Найти когорты детей
        const childCohorts = await db
          .select({ participantGroupId: participantGroupMembers.participantGroupId })
          .from(participantGroupMembers)
          .where(inArray(participantGroupMembers.memberId, childMemberIds));
        
        const childCohortIds = childCohorts.map(c => c.participantGroupId);
        
        if (childCohortIds.length > 0) {
          // Найти Activities через когорты детей
          const parentActivities = await db
            .select({ activityId: activityAssignments.activityId })
            .from(activityAssignments)
            .where(inArray(activityAssignments.participantGroupId, childCohortIds));
          
          const parentActivityIds = parentActivities.map(a => a.activityId).filter((id): id is string => id !== null);
          activityIds.push(...parentActivityIds);
        }
      }
    }
  }

  const uniqueActivityIds = [...new Set(activityIds)];

  // 4. Получаем события из attendance
  // Для Student - события, на которые он записан
  // Для Parent - события, на которые записаны дети
  let attendedEventIds: string[] = [];
  
  if (member.role?.name === "Student") {
    // Для Student: получаем события, на которые он записан напрямую
    const studentAttendance = await db
      .select({ eventId: attendance.eventId })
      .from(attendance)
      .where(eq(attendance.studentId, memberId));
    
    attendedEventIds = studentAttendance.map(a => a.eventId);
  } else if (member.role?.name === "Parent" && childMemberIds.length > 0) {
    // Для Parent: получаем события, на которые записаны дети
    const childrenAttendance = await db
      .select({ eventId: attendance.eventId })
      .from(attendance)
      .where(inArray(attendance.studentId, childMemberIds));
    
    attendedEventIds = childrenAttendance.map(a => a.eventId);
    // Убираем дубликаты
    attendedEventIds = [...new Set(attendedEventIds)];
  }

  // Формируем условие фильтрации
  const conditions: SQL[] = [eq(events.organizationId, organizationId)];

  // Собираем все условия для фильтрации событий
  const eventConditions: SQL[] = [];

  // Условие 1: События, привязанные к Activities (через activity_assignments)
  if (uniqueActivityIds.length > 0) {
    eventConditions.push(inArray(events.activityId, uniqueActivityIds));
  }

  // Условие 2: События, на которые записан Student или его дети (через attendance)
  if (attendedEventIds.length > 0) {
    eventConditions.push(inArray(events.id, attendedEventIds));
  }

  // Если есть хотя бы одно условие, объединяем их через OR
  if (eventConditions.length > 0) {
    if (eventConditions.length === 1) {
      conditions.push(eventConditions[0]);
    } else {
      conditions.push(or(...eventConditions));
    }
  } else {
    // Если нет доступа ни к чему
    return eq(events.id, "00000000-0000-0000-0000-000000000000");
  }

  return and(...conditions);
}

