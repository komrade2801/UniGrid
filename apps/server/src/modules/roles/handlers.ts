import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import { roles } from "@shared/schema";
import { eq, isNull, or, sql } from "drizzle-orm";
import { updateRoleDto } from "./dto.js";

const db = getDb();

/**
 * GET /api/roles
 * Получить список ролей для текущей организации (с permissionsConfig для матрицы прав)
 */
export async function listRolesHandler(c: Context) {
  try {
    const organizationId = c.get("organizationId");

    if (!organizationId) {
      return c.json({ error: "Organization ID не найден" }, 400);
    }

    const rolesList = await db
      .select({
        id: roles.id,
        name: roles.name,
        isSystem: sql<boolean>`${roles.organizationId} IS NULL`,
        isEditable: roles.isEditable,
        permissionsConfig: roles.permissionsConfig,
      })
      .from(roles)
      .where(
        or(
          isNull(roles.organizationId),
          eq(roles.organizationId, organizationId)
        )
      );

    return c.json(rolesList);
  } catch (error) {
    console.error("Error fetching roles:", error);
    return c.json({ error: "Не удалось получить список ролей" }, 500);
  }
}

/**
 * GET /api/roles/:id
 * Получить одну роль по ID (с проверкой доступа организации)
 */
export async function getRoleHandler(c: Context) {
  try {
    const organizationId = c.get("organizationId");
    const roleId = c.req.param("id");

    if (!organizationId) {
      return c.json({ error: "Organization ID не найден" }, 400);
    }

    const [role] = await db
      .select()
      .from(roles)
      .where(eq(roles.id, roleId))
      .limit(1);

    if (!role) {
      return c.json({ error: "Роль не найдена" }, 404);
    }

    // Доступ: системная роль или роль текущей организации
    const isSystem = role.organizationId === null;
    const isOrgRole = role.organizationId === organizationId;
    if (!isSystem && !isOrgRole) {
      return c.json({ error: "Доступ запрещён" }, 403);
    }

    return c.json({
      id: role.id,
      name: role.name,
      isSystem,
      isEditable: role.isEditable,
      permissionsConfig: role.permissionsConfig,
    });
  } catch (error) {
    console.error("Error fetching role:", error);
    return c.json({ error: "Не удалось получить роль" }, 500);
  }
}

/**
 * PATCH /api/roles/:id
 * Обновить permissionsConfig роли (только для редактируемых ролей)
 */
export async function updateRoleHandler(c: Context) {
  try {
    const organizationId = c.get("organizationId");
    const roleId = c.req.param("id");

    if (!organizationId) {
      return c.json({ error: "Organization ID не найден" }, 400);
    }

    const body = await c.req.json();
    const parsed = updateRoleDto.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Неверный формат данных", details: parsed.error.flatten() }, 400);
    }

    const [role] = await db
      .select({ organizationId: roles.organizationId, isEditable: roles.isEditable })
      .from(roles)
      .where(eq(roles.id, roleId))
      .limit(1);

    if (!role) {
      return c.json({ error: "Роль не найдена" }, 404);
    }

    const isSystem = role.organizationId === null;
    const isOrgRole = role.organizationId === organizationId;
    if (!isSystem && !isOrgRole) {
      return c.json({ error: "Доступ запрещён" }, 403);
    }

    if (!role.isEditable) {
      return c.json({ error: "Эту роль нельзя редактировать" }, 403);
    }

    await db
      .update(roles)
      .set({ permissionsConfig: parsed.data.permissionsConfig })
      .where(eq(roles.id, roleId));

    const [updated] = await db
      .select({ id: roles.id, name: roles.name, permissionsConfig: roles.permissionsConfig, isEditable: roles.isEditable })
      .from(roles)
      .where(eq(roles.id, roleId))
      .limit(1);

    return c.json(updated);
  } catch (error) {
    console.error("Error updating role:", error);
    return c.json({ error: "Не удалось обновить роль" }, 500);
  }
}

/**
 * GET /api/roles/public
 * Публичный endpoint для получения системных ролей (без авторизации)
 * Возвращает только системные роли (organizationId = null)
 */
export async function listPublicRolesHandler(c: Context) {
  try {
    console.log(`[Roles] GET /api/roles/public`);

    // Получаем только системные роли (organizationId = null)
    const rolesList = await db
      .select({
        id: roles.id,
        name: roles.name,
        isSystem: sql<boolean>`${roles.organizationId} IS NULL`,
      })
      .from(roles)
      .where(isNull(roles.organizationId));

    return c.json(rolesList);
  } catch (error) {
    console.error("Error fetching public roles:", error);
    return c.json({ error: "Не удалось получить список ролей" }, 500);
  }
}
