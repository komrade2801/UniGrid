import type { Context } from "hono";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { participantGroups, activityAssignments, participantGroupMembers, organizationMembers, users, roles, userRelationships } from "@shared/schema";
import { eq, count, and, inArray, or, like, sql, notInArray } from "drizzle-orm";
import { createCohortDto, updateCohortDto } from "./dto.js";
import { applyCohortScopeFilter } from "../../lib/scope-filtering.js";
import { canAccessCohort, getMemberWithPermissions } from "../../lib/access-control.js";

const db = getDb();

export async function listCohortsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const scopeFilter = await applyCohortScopeFilter(memberId, organizationId);

    if (!scopeFilter) {
      return c.json({ error: "Нет прав на просмотр когорт" }, 403);
    }

    const cohorts = await db
      .select()
      .from(participantGroups)
      .where(scopeFilter);

    return c.json(cohorts);
  } catch (error) {
    console.error("[Cohorts] GET /api/cohorts - Ошибка:", error);
    return c.json({ error: "Не удалось получить список когорт" }, 500);
  }
}

export async function getCohortHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "view");
    if (!hasAccess) return c.json({ error: "Нет доступа" }, 403);

    const [cohort] = await db
      .select()
      .from(participantGroups)
      .where(eq(participantGroups.id, cohortId))
      .limit(1);

    if (!cohort) return c.json({ error: "Когорта не найдена" }, 404);

    return c.json(cohort);
  } catch (error) {
    console.error(`[Cohorts] GET /api/cohorts/:id - Ошибка:`, error);
    return c.json({ error: "Не удалось получить когорту" }, 500);
  }
}

export async function getCohortMembersHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "view");
    if (!hasAccess) return c.json({ error: "Нет доступа" }, 403);

    const members = await db
      .select({
        id: organizationMembers.id,
        userId: organizationMembers.userId,
        fullName: users.fullName,
        login: users.login,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: roles.name,
        roleId: organizationMembers.roleId,
        addedAt: participantGroupMembers.addedAt,
        profileData: users.profileData,
      })
      .from(participantGroupMembers)
      .innerJoin(organizationMembers, eq(participantGroupMembers.memberId, organizationMembers.id))
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(eq(participantGroupMembers.participantGroupId, cohortId));

    // Получаем информацию о родителях для учеников
    const studentUserIds = members
      .filter((m) => m.role === "Student")
      .map((m) => m.userId);
    
    const parentRelations = studentUserIds.length > 0
      ? await db
          .select({
            childId: userRelationships.childId,
            parentId: userRelationships.parentId,
          })
          .from(userRelationships)
          .where(inArray(userRelationships.childId, studentUserIds))
      : [];

    // Получаем информацию о родителях (email и phone)
    const parentUserIds = parentRelations.map((r) => r.parentId);
    const parentUsers = parentUserIds.length > 0
      ? await db
          .select({
            id: users.id,
            email: users.email,
            phone: users.phone,
          })
          .from(users)
          .where(inArray(users.id, parentUserIds))
      : [];

    const parentMap = new Map(
      parentUsers.map((p) => [p.id, { email: p.email, phone: p.phone }])
    );
    const childToParentMap = new Map(
      parentRelations.map((r) => [r.childId, r.parentId])
    );

    // Трансформируем для удобства фронтенда
    const transformedMembers = members.map((m) => {
      const parentId = childToParentMap.get(m.userId);
      const parentInfo = parentId ? parentMap.get(parentId) : null;

      return {
        id: m.id,
        userId: m.userId,
        fullName: m.fullName,
        login: m.login,
        email: m.email,
        phone: m.phone,
        avatarUrl: m.avatarUrl,
        role: m.role,
        roleId: m.roleId,
        addedAt: m.addedAt,
        birthDate: m.profileData?.birthDate ?? null,
        // Информация о родителе (только для учеников)
        parent: parentInfo ? {
          email: parentInfo.email,
          phone: parentInfo.phone,
        } : null,
      };
    });

    return c.json(transformedMembers);
  } catch (error) {
    console.error(`[Cohorts] GET /api/cohorts/:id/members - Ошибка:`, error);
    return c.json({ error: "Не удалось получить участников когорты" }, 500);
  }
}

export async function createCohortHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions.groups?.create) {
      return c.json({ error: "Нет прав на создание когорт" }, 403);
    }

    const body = await c.req.json();
    const validatedData = createCohortDto.parse(body);

    const [newCohort] = await db
      .insert(participantGroups)
      .values({
        organizationId,
        name: validatedData.name,
        type: validatedData.type,
        description: validatedData.description,
        tags: validatedData.tags,
        isArchived: validatedData.isArchived ?? false,
      })
      .returning();

    return c.json(newCohort, 201);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(`[Cohorts] Ошибка валидации:`, error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error(`[Cohorts] POST /api/cohorts - Ошибка:`, error);
    return c.json({ error: "Не удалось создать когорту" }, 500);
  }
}

export async function updateCohortHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на редактирование" }, 403);

    const body = await c.req.json();
    const validatedData = updateCohortDto.parse(body);

    const [updatedCohort] = await db
      .update(participantGroups)
      .set({
        name: validatedData.name,
        type: validatedData.type,
        description: validatedData.description,
        tags: validatedData.tags,
        isArchived: validatedData.isArchived,
      })
      .where(eq(participantGroups.id, cohortId))
      .returning();

    if (!updatedCohort) return c.json({ error: "Когорта не найдена" }, 404);

    return c.json(updatedCohort);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(`[Cohorts] Ошибка валидации:`, error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error("Error updating cohort:", error);
    return c.json({ error: "Не удалось обновить когорту" }, 500);
  }
}

export async function deleteCohortHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "delete");
    if (!hasAccess) return c.json({ error: "Нет прав на удаление" }, 403);

    // 1. Проверка зависимостей (Activity Assignments)
    // Если когорта привязана к активности, ее нельзя удалить просто так, надо сначала отвязать.
    // Но это CASCADE constraint, так что мы могли бы удалить.
    // Однако, если мы хотим предложить архивацию вместо удаления, проверим использование.
    
    const [usageStats] = await db
      .select({ count: count() })
      .from(activityAssignments)
      .where(eq(activityAssignments.participantGroupId, cohortId));

    if ((usageStats?.count ?? 0) > 0) {
       return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "Когорта используется в активностях. Рекомендуется архивировать или сначала удалить привязки." 
      }, 409);
    }

    const [deletedCohort] = await db
      .delete(participantGroups)
      .where(eq(participantGroups.id, cohortId))
      .returning();

    if (!deletedCohort) return c.json({ error: "Когорта не найдена" }, 404);

    return c.json({ success: true, message: "Когорта полностью удалена" });
  } catch (error) {
    console.error("Error deleting cohort:", error);
    if (error instanceof Error && (error as any).code === '23503') {
       return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "Обнаружены связанные данные. Рекомендуется архивировать." 
      }, 409);
    }
    return c.json({ error: "Не удалось удалить когорту" }, 500);
  }
}

export async function archiveCohortHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на архивацию" }, 403);

    const [archivedCohort] = await db
      .update(participantGroups)
      .set({ 
        isArchived: true,
        archivedAt: new Date(),
      })
      .where(eq(participantGroups.id, cohortId))
      .returning();

    if (!archivedCohort) return c.json({ error: "Когорта не найдена" }, 404);

    return c.json({ success: true, message: "Когорта архивирована" });
  } catch (error) {
    console.error("Error archiving cohort:", error);
    return c.json({ error: "Не удалось архивировать когорту" }, 500);
  }
}

/**
 * POST /api/cohorts/:id/members
 * Добавить участников в когорту
 */
export async function addCohortMembersHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на редактирование" }, 403);

    const body = await c.req.json();
    const { memberIds } = z.object({
      memberIds: z.array(z.string().uuid()),
    }).parse(body);

    if (memberIds.length === 0) {
      return c.json({ error: "Не указаны участники для добавления" }, 400);
    }

    // Получаем информацию о когорте, чтобы проверить её тип
    const [cohort] = await db
      .select()
      .from(participantGroups)
      .where(eq(participantGroups.id, cohortId))
      .limit(1);

    if (!cohort) return c.json({ error: "Когорта не найдена" }, 404);

    // Проверяем, что участники существуют и принадлежат организации
    const existingMembers = await db
      .select({
        id: organizationMembers.id,
        roleId: organizationMembers.roleId,
      })
      .from(organizationMembers)
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          inArray(organizationMembers.id, memberIds)
        )
      );

    if (existingMembers.length !== memberIds.length) {
      return c.json({ error: "Некоторые участники не найдены или не принадлежат организации" }, 400);
    }

    // Проверяем соответствие типа когорты и ролей участников
    if (cohort.type === "students") {
      // Проверяем, что все участники - ученики
      const memberRoles = await db
        .select({
          id: organizationMembers.id,
          roleName: roles.name,
        })
        .from(organizationMembers)
        .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(inArray(organizationMembers.id, memberIds));

      const nonStudents = memberRoles.filter(m => {
        const roleName = (m.roleName || "").toLowerCase();
        return !roleName.includes("student") && !roleName.includes("ученик");
      });

      if (nonStudents.length > 0) {
        return c.json({ 
          error: "В группу для учеников можно добавлять только учеников",
          details: `Найдено ${nonStudents.length} участников, которые не являются учениками`
        }, 400);
      }
    } else if (cohort.type === "staff") {
      // Проверяем, что все участники - персонал
      const memberRoles = await db
        .select({
          id: organizationMembers.id,
          roleName: roles.name,
        })
        .from(organizationMembers)
        .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(inArray(organizationMembers.id, memberIds));

      const students = memberRoles.filter(m => {
        const roleName = (m.roleName || "").toLowerCase();
        return roleName.includes("student") || roleName.includes("ученик");
      });

      if (students.length > 0) {
        return c.json({ 
          error: "В группу для персонала можно добавлять только персонал",
          details: `Найдено ${students.length} участников, которые являются учениками`
        }, 400);
      }
    }
    // Если тип "mixed" - разрешаем всех

    // Проверяем, что участники еще не в когорте
    const existingInCohort = await db
      .select({ memberId: participantGroupMembers.memberId })
      .from(participantGroupMembers)
      .where(
        and(
          eq(participantGroupMembers.participantGroupId, cohortId),
          inArray(participantGroupMembers.memberId, memberIds)
        )
      );

    const existingIds = new Set(existingInCohort.map(m => m.memberId));
    const newMemberIds = memberIds.filter(id => !existingIds.has(id));

    if (newMemberIds.length === 0) {
      return c.json({ error: "Все указанные участники уже в когорте" }, 400);
    }

    // Добавляем участников
    await db
      .insert(participantGroupMembers)
      .values(
        newMemberIds.map(memberId => ({
          participantGroupId: cohortId,
          memberId,
        }))
      );

    return c.json({ success: true, added: newMemberIds.length });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error("[Cohorts] POST /api/cohorts/:id/members - Ошибка:", error);
    return c.json({ error: "Не удалось добавить участников" }, 500);
  }
}

/**
 * DELETE /api/cohorts/:id/members/:memberId
 * Удалить участника из когорты
 */
export async function removeCohortMemberHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberIdToRemove = c.req.param("memberId");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на редактирование" }, 403);

    await db
      .delete(participantGroupMembers)
      .where(
        and(
          eq(participantGroupMembers.participantGroupId, cohortId),
          eq(participantGroupMembers.memberId, memberIdToRemove)
        )
      );

    return c.json({ success: true });
  } catch (error) {
    console.error("[Cohorts] DELETE /api/cohorts/:id/members/:memberId - Ошибка:", error);
    return c.json({ error: "Не удалось удалить участника" }, 500);
  }
}

/**
 * GET /api/cohorts/:id/available-members
 * Получить список доступных участников для добавления в когорту (с фильтрацией и поиском)
 */
export async function getAvailableMembersHandler(c: Context) {
  try {
    const cohortId = c.req.param("id");
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const search = c.req.query("search");
    const roleFilter = c.req.query("role"); // "students" | "staff" | "all"

    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessCohort(memberId, cohortId, "view");
    if (!hasAccess) return c.json({ error: "Нет доступа" }, 403);

    // Получаем информацию о когорте, чтобы узнать её тип
    const [cohort] = await db
      .select()
      .from(participantGroups)
      .where(eq(participantGroups.id, cohortId))
      .limit(1);

    if (!cohort) return c.json({ error: "Когорта не найдена" }, 404);

    // Получаем участников, которые уже в когорте
    const existingMembers = await db
      .select({ memberId: participantGroupMembers.memberId })
      .from(participantGroupMembers)
      .where(eq(participantGroupMembers.participantGroupId, cohortId));

    const existingMemberIds = existingMembers.map(m => m.memberId);

    // Строим условия для запроса
    const conditions = [
      eq(organizationMembers.organizationId, organizationId),
      eq(organizationMembers.isActive, true),
    ];

    // Исключаем участников, которые уже в когорте
    if (existingMemberIds.length > 0) {
      conditions.push(notInArray(organizationMembers.id, existingMemberIds));
    }

    // Автоматическая фильтрация по типу когорты
    // Если когорта только для учеников - показываем только учеников
    // Если когорта только для персонала - показываем только персонал
    // Если смешанная - показываем всех (или по фильтру roleFilter)
    let effectiveRoleFilter = roleFilter;
    if (cohort.type === "students") {
      effectiveRoleFilter = "students";
    } else if (cohort.type === "staff") {
      effectiveRoleFilter = "staff";
    }
    // Если mixed - используем переданный roleFilter или "all"

    // Фильтрация по роли (students/staff)
    if (effectiveRoleFilter === "students") {
      // Фильтруем по ролям учеников: Student, Parent
      conditions.push(
        inArray(roles.name, ["Student", "Parent"])
      );
    } else if (effectiveRoleFilter === "staff") {
      // Фильтруем персонал: Owner, Admin, Trainer (не Student и не Parent)
      conditions.push(
        inArray(roles.name, ["Owner", "Admin", "Trainer"])
      );
    }

    // Поиск по имени или email
    if (search) {
      const searchPattern = `%${search}%`;
      conditions.push(
        or(
          like(users.fullName, searchPattern),
          like(users.email, searchPattern)
        )!
      );
    }

    const availableMembers = await db
      .select({
        id: organizationMembers.id,
        userId: organizationMembers.userId,
        fullName: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        roleId: organizationMembers.roleId,
        roleName: roles.name,
        isActive: organizationMembers.isActive,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(and(...conditions))
      .limit(50);

    return c.json(availableMembers);
  } catch (error) {
    console.error("[Cohorts] GET /api/cohorts/:id/available-members - Ошибка:", error);
    return c.json({ error: "Не удалось получить список доступных участников" }, 500);
  }
}
