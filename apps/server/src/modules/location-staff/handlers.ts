import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import { locationStaff, organizationMembers, users, roles } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { canAssignStaff, canAccessLocation } from "../../lib/access-control.js";

const db = getDb();

/**
 * GET /api/locations/:locationId/staff
 * Получить список персонала локации
 */
export async function getLocationStaffHandler(c: Context) {
  try {
    const locationId = c.req.param("locationId");
    const memberId = c.get("memberId");

    // Проверка доступа к локации
    if (!(await canAccessLocation(memberId, locationId, "view"))) {
      return c.json({ error: "Нет доступа к этой локации" }, 403);
    }

    // Получаем персонал с JOIN на members и users
    const staff = await db
      .select({
        id: locationStaff.id,
        roleInLocation: locationStaff.roleInLocation,
        isPrimary: locationStaff.isPrimary,
        createdAt: locationStaff.createdAt,
        member: {
          id: organizationMembers.id,
          name: users.fullName,
          email: users.email,
          role: roles.name,
        },
      })
      .from(locationStaff)
      .innerJoin(
        organizationMembers,
        eq(locationStaff.staffMemberId, organizationMembers.id)
      )
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(eq(locationStaff.locationId, locationId));

    return c.json(staff);
  } catch (error) {
    console.error("Error fetching location staff:", error);
    return c.json({ error: "Не удалось получить персонал локации" }, 500);
  }
}

/**
 * POST /api/locations/:locationId/staff
 * Назначить сотрудника на локацию
 */
export async function assignStaffToLocationHandler(c: Context) {
  try {
    const locationId = c.req.param("locationId");
    const memberId = c.get("memberId");
    const body = await c.req.json();

    const { staffMemberId, roleInLocation } = body;

    if (!staffMemberId) {
      return c.json({ error: "staffMemberId обязателен" }, 400);
    }

    // Проверка прав на назначение персонала
    if (!(await canAssignStaff(memberId, "location"))) {
      return c.json(
        { error: "Нет прав на назначение персонала" },
        403
      );
    }

    // Проверка доступа к локации
    if (!(await canAccessLocation(memberId, locationId, "edit"))) {
      return c.json({ error: "Нет доступа к этой локации" }, 403);
    }

    // Проверка, не назначен ли уже этот сотрудник
    const [existing] = await db
      .select()
      .from(locationStaff)
      .where(
        and(
          eq(locationStaff.locationId, locationId),
          eq(locationStaff.staffMemberId, staffMemberId)
        )
      )
      .limit(1);

    if (existing) {
      return c.json(
        { error: "Сотрудник уже назначен на эту локацию" },
        409
      );
    }

    // Добавляем персонал
    const [newStaff] = await db
      .insert(locationStaff)
      .values({
        locationId,
        staffMemberId,
        roleInLocation: roleInLocation || "administrator",
        isPrimary: false,
      })
      .returning();

    return c.json(newStaff, 201);
  } catch (error) {
    console.error("Error assigning staff to location:", error);
    return c.json({ error: "Не удалось назначить сотрудника" }, 500);
  }
}

/**
 * DELETE /api/locations/:locationId/staff/:staffId
 * Отозвать сотрудника с локации
 */
export async function removeStaffFromLocationHandler(c: Context) {
  try {
    const locationId = c.req.param("locationId");
    const staffId = c.req.param("staffId");
    const memberId = c.get("memberId");

    // Проверка прав на управление персоналом
    if (!(await canAssignStaff(memberId, "location"))) {
      return c.json(
        { error: "Нет прав на управление персоналом" },
        403
      );
    }

    // Проверка доступа к локации
    if (!(await canAccessLocation(memberId, locationId, "edit"))) {
      return c.json({ error: "Нет доступа к этой локации" }, 403);
    }

    // Удаляем запись
    await db
      .delete(locationStaff)
      .where(
        and(
          eq(locationStaff.id, staffId),
          eq(locationStaff.locationId, locationId)
        )
      );

    return c.json({ success: true, message: "Сотрудник отозван" });
  } catch (error) {
    console.error("Error removing staff from location:", error);
    return c.json({ error: "Не удалось отозвать сотрудника" }, 500);
  }
}

