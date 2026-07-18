import type { Context } from "hono";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { activityAssignments, organizationMembers, participantGroups, users, activities, locations, roles } from "@shared/schema";
import { eq, and, isNotNull } from "drizzle-orm";
import { createAssignmentDto } from "./dto.js";
import { canAccessActivity } from "../../lib/access-control.js";
import { syncAttendanceForActivityEvents } from "../../lib/event-generator.js";

const db = getDb();

export async function listAssignmentsHandler(c: Context) {
  try {
    const activityId = c.req.query("activityId");
    const participantGroupId = c.req.query("participantGroupId");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);
    if (!activityId && !participantGroupId) {
      return c.json({ error: "activityId or participantGroupId is required" }, 400);
    }

    // Access control
    if (activityId) {
      const hasAccess = await canAccessActivity(memberId, activityId, "view");
      if (!hasAccess) return c.json({ error: "Нет доступа" }, 403);
    }
    // TODO: Add specific access control for participantGroupId if needed

    let query = db
      .select({
        id: activityAssignments.id,
        activityId: activityAssignments.activityId,
        activityName: activities.name,
        locationName: locations.name,
        memberId: activityAssignments.memberId,
        memberName: users.fullName,
        participantGroupId: activityAssignments.participantGroupId,
        groupName: participantGroups.name,
        createdAt: activityAssignments.createdAt,
      })
      .from(activityAssignments)
      .leftJoin(organizationMembers, eq(activityAssignments.memberId, organizationMembers.id))
      .leftJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(participantGroups, eq(activityAssignments.participantGroupId, participantGroups.id))
      .leftJoin(activities, eq(activityAssignments.activityId, activities.id))
      .leftJoin(locations, eq(activities.defaultLocationId, locations.id));

    if (activityId) {
      query = query.where(eq(activityAssignments.activityId, activityId)) as any;
    } else if (participantGroupId) {
      query = query.where(eq(activityAssignments.participantGroupId, participantGroupId)) as any;
    }

    const assignments = await query;

    return c.json(assignments);
  } catch (error) {
    console.error("[Assignments] GET - Ошибка:", error);
    return c.json({ error: "Не удалось получить назначения" }, 500);
  }
}

export async function createAssignmentHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const body = await c.req.json();
    const validatedData = createAssignmentDto.parse(body);

    const hasAccess = await canAccessActivity(memberId, validatedData.activityId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на редактирование активности" }, 403);

    const [newAssignment] = await db
      .insert(activityAssignments)
      .values({
        activityId: validatedData.activityId,
        memberId: validatedData.memberId,
        participantGroupId: validatedData.participantGroupId,
      })
      .returning();

    // Синхронизируем attendance для будущих событий активности
    // Делаем это асинхронно, чтобы не замедлять ответ
    // Синхронизируем только если добавлен студент или cohort (не тренер)
    if (validatedData.participantGroupId || validatedData.memberId) {
      // Проверяем, является ли memberId студентом
      if (validatedData.memberId) {
        const [member] = await db
          .select({ roleName: roles.name })
          .from(organizationMembers)
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(eq(organizationMembers.id, validatedData.memberId))
          .limit(1);

        // Синхронизируем только если это студент или cohort
        if (member?.roleName === "Student" || validatedData.participantGroupId) {
          syncAttendanceForActivityEvents(validatedData.activityId).catch(error => {
            console.error(`[Assignments] Failed to sync attendance for activity ${validatedData.activityId}:`, error);
          });
        }
      } else if (validatedData.participantGroupId) {
        // Cohort добавлен - синхронизируем
        syncAttendanceForActivityEvents(validatedData.activityId).catch(error => {
          console.error(`[Assignments] Failed to sync attendance for activity ${validatedData.activityId}:`, error);
        });
      }
    }

    return c.json(newAssignment, 201);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error("[Assignments] Ошибка валидации:", error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error("[Assignments] POST - Ошибка:", error);
    return c.json({ error: "Не удалось создать назначение" }, 500);
  }
}

export async function deleteAssignmentHandler(c: Context) {
  try {
    const id = c.req.param("id");
    const memberId = c.get("memberId");
    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    // Need to find activityId first to check permissions
    const [assignment] = await db
        .select()
        .from(activityAssignments)
        .where(eq(activityAssignments.id, id))
        .limit(1);
        
    if (!assignment) return c.json({ error: "Назначение не найдено" }, 404);

    const hasAccess = await canAccessActivity(memberId, assignment.activityId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на редактирование активности" }, 403);

    await db
      .delete(activityAssignments)
      .where(eq(activityAssignments.id, id));

    // Синхронизируем attendance для будущих событий активности
    // Делаем это асинхронно, чтобы не замедлять ответ
    // Синхронизируем только если удален студент или cohort (не тренер)
    if (assignment.participantGroupId || assignment.memberId) {
      // Проверяем, является ли memberId студентом
      if (assignment.memberId) {
        const [member] = await db
          .select({ roleName: roles.name })
          .from(organizationMembers)
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(eq(organizationMembers.id, assignment.memberId))
          .limit(1);

        // Синхронизируем только если это студент или cohort
        if (member?.roleName === "Student" || assignment.participantGroupId) {
          syncAttendanceForActivityEvents(assignment.activityId).catch(error => {
            console.error(`[Assignments] Failed to sync attendance for activity ${assignment.activityId}:`, error);
          });
        }
      } else if (assignment.participantGroupId) {
        // Cohort удален - синхронизируем
        syncAttendanceForActivityEvents(assignment.activityId).catch(error => {
          console.error(`[Assignments] Failed to sync attendance for activity ${assignment.activityId}:`, error);
        });
      }
    }

    return c.json({ success: true });
  } catch (error) {
    console.error("[Assignments] DELETE - Ошибка:", error);
    return c.json({ error: "Не удалось удалить назначение" }, 500);
  }
}
