import type { Context } from "hono";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { locations, groups, events, activities } from "@shared/schema";
import { eq, and, count } from "drizzle-orm";
import { createLocationDto, updateLocationDto } from "./dto.js";
import { applyLocationScopeFilter } from "../../lib/scope-filtering.js";
import { canAccessLocation, getMemberWithPermissions } from "../../lib/access-control.js";

const db = getDb();

/**
 * GET /api/locations
 * Получить список локаций с применением scope-filtering
 */
export async function listLocationsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    console.log(`[Locations] GET /api/locations - memberId: ${memberId}, organizationId: ${organizationId}`);

    if (!memberId || !organizationId) {
      console.error(`[Locations] GET /api/locations - Не авторизован: memberId=${memberId}, organizationId=${organizationId}`);
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Применяем scope-фильтр
    const scopeFilter = await applyLocationScopeFilter(memberId, organizationId);

    if (!scopeFilter) {
      console.error(`[Locations] GET /api/locations - Нет прав на просмотр локаций для memberId: ${memberId}`);
      return c.json({ error: "Нет прав на просмотр локаций" }, 403);
    }

    // Получаем локации
    const locationsList = await db
      .select({
        id: locations.id,
        organizationId: locations.organizationId,
        name: locations.name,
        metadata: locations.metadata,
      })
      .from(locations)
      .where(scopeFilter);

    console.log(`[Locations] GET /api/locations - Найдено локаций: ${locationsList.length}`);
    return c.json(locationsList);
  } catch (error) {
    console.error("[Locations] GET /api/locations - Ошибка:", error);
    return c.json({ error: "Не удалось получить список локаций" }, 500);
  }
}

/**
 * GET /api/locations/:id
 * Получить одну локацию по ID с проверкой доступа
 */
export async function getLocationHandler(c: Context) {
  try {
    const locationId = c.req.param("id");
    const memberId = c.get("memberId");

    console.log(`[Locations] GET /api/locations/:id - locationId: ${locationId}, memberId: ${memberId}`);

    if (!memberId) {
      console.error(`[Locations] GET /api/locations/:id - Не авторизован: memberId=${memberId}`);
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверка доступа к локации
    const hasAccess = await canAccessLocation(memberId, locationId, "view");
    console.log(`[Locations] GET /api/locations/:id - Доступ: ${hasAccess}`);
    
    if (!hasAccess) {
      console.error(`[Locations] GET /api/locations/:id - Нет доступа к локации ${locationId} для memberId: ${memberId}`);
      return c.json({ error: "Нет доступа к этой локации" }, 403);
    }

    // Получаем локацию
    const location = await db
      .select({
        id: locations.id,
        organizationId: locations.organizationId,
        name: locations.name,
        metadata: locations.metadata,
      })
      .from(locations)
      .where(eq(locations.id, locationId))
      .limit(1);

    if (location.length === 0) {
      console.error(`[Locations] GET /api/locations/:id - Локация не найдена: ${locationId}`);
      return c.json({ error: "Локация не найдена" }, 404);
    }

    console.log(`[Locations] GET /api/locations/:id - Локация найдена: ${location[0].name}`);
    return c.json(location[0]);
  } catch (error) {
    console.error(`[Locations] GET /api/locations/:id - Ошибка:`, error);
    return c.json({ error: "Не удалось получить локацию" }, 500);
  }
}

/**
 * POST /api/locations
 * Создать новую локацию
 */
export async function createLocationHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    console.log(`[Locations] POST /api/locations - memberId: ${memberId}, organizationId: ${organizationId}`);

    if (!memberId || !organizationId) {
      console.error(`[Locations] POST /api/locations - Не авторизован: memberId=${memberId}, organizationId=${organizationId}`);
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверка разрешения на создание
    console.log(`[Locations] POST /api/locations - Получение member с разрешениями для memberId: ${memberId}`);
    const member = await getMemberWithPermissions(memberId);
    
    if (!member) {
      console.error(`[Locations] POST /api/locations - Пользователь не найден для memberId: ${memberId}`);
      return c.json({ error: "Пользователь не найден" }, 404);
    }

    console.log(`[Locations] POST /api/locations - Member найден: role=${member.role?.name}, hasPermissions=${!!member.effectivePermissions}`);
    
    const perms = member.effectivePermissions.locations;
    console.log(`[Locations] POST /api/locations - Locations permissions:`, JSON.stringify(perms, null, 2));
    
    if (!perms?.create) {
      console.error(`[Locations] POST /api/locations - Нет прав на создание локаций для memberId: ${memberId}`);
      return c.json({ error: "Нет прав на создание локаций" }, 403);
    }

    // Валидация данных
    const body = await c.req.json();
    console.log(`[Locations] POST /api/locations - Тело запроса:`, JSON.stringify(body, null, 2));
    
    const validatedData = createLocationDto.parse(body);
    console.log(`[Locations] POST /api/locations - Валидация пройдена:`, JSON.stringify(validatedData, null, 2));

    // Создаем локацию
    console.log(`[Locations] POST /api/locations - Создание локации в БД...`);
    const [newLocation] = await db
      .insert(locations)
      .values({
        organizationId,
        name: validatedData.name,
        metadata: validatedData.metadata,
      })
      .returning();

    console.log(`[Locations] POST /api/locations - Локация создана успешно: id=${newLocation.id}, name=${newLocation.name}`);
    return c.json(newLocation, 201);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(`[Locations] POST /api/locations - Ошибка валидации:`, error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error(`[Locations] POST /api/locations - Ошибка создания локации:`, error);
    if (error instanceof Error) {
      console.error(`[Locations] POST /api/locations - Stack trace:`, error.stack);
    }
    return c.json({ error: "Не удалось создать локацию" }, 500);
  }
}

/**
 * PUT /api/locations/:id
 * Обновить локацию
 */
export async function updateLocationHandler(c: Context) {
  try {
    const locationId = c.req.param("id");
    const memberId = c.get("memberId");

    console.log(`[Locations] PUT /api/locations/:id - locationId: ${locationId}, memberId: ${memberId}`);

    if (!memberId) {
      console.error(`[Locations] PUT /api/locations/:id - Не авторизован: memberId=${memberId}`);
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверка доступа к локации
    const hasAccess = await canAccessLocation(memberId, locationId, "edit");
    console.log(`[Locations] PUT /api/locations/:id - Доступ на редактирование: ${hasAccess}`);
    
    if (!hasAccess) {
      console.error(`[Locations] PUT /api/locations/:id - Нет прав на редактирование локации ${locationId} для memberId: ${memberId}`);
      return c.json({ error: "Нет прав на редактирование этой локации" }, 403);
    }

    // Валидация данных
    const body = await c.req.json();
    const validatedData = updateLocationDto.parse(body);

    // Обновляем локацию
    const [updatedLocation] = await db
      .update(locations)
      .set({
        name: validatedData.name,
        metadata: validatedData.metadata,
      })
      .where(eq(locations.id, locationId))
      .returning();

    if (!updatedLocation) {
      console.error(`[Locations] PUT /api/locations/:id - Локация не найдена: ${locationId}`);
      return c.json({ error: "Локация не найдена" }, 404);
    }

    console.log(`[Locations] PUT /api/locations/:id - Локация обновлена: ${updatedLocation.name}`);
    return c.json(updatedLocation);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(`[Locations] PUT /api/locations/:id - Ошибка валидации:`, error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error(`[Locations] PUT /api/locations/:id - Ошибка:`, error);
    return c.json({ error: "Не удалось обновить локацию" }, 500);
  }
}

/**
 * DELETE /api/locations/:id
 * Удалить локацию
 */
export async function deleteLocationHandler(c: Context) {
  try {
    const locationId = c.req.param("id");
    const memberId = c.get("memberId");

    console.log(`[Locations] DELETE /api/locations/:id - locationId: ${locationId}, memberId: ${memberId}`);

    if (!memberId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверка доступа к локации
    const hasAccess = await canAccessLocation(memberId, locationId, "delete");
    if (!hasAccess) {
      return c.json({ error: "Нет прав на удаление этой локации" }, 403);
    }

    // Проверяем, используется ли локация в событиях (Events)
    // События - это критические данные, которые могут быть связаны с финансами/посещаемостью
    const [eventStats] = await db
      .select({ count: count() })
      .from(events)
      .where(eq(events.locationId, locationId));

    if ((eventStats?.count ?? 0) > 0) {
       return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "В этой локации уже проводились занятия. Удаление приведет к потере отчетности. Рекомендуется архивировать." 
      }, 409);
    }

    // Проверка на использование в Activities (как дефолтная локация)
    const [activityStats] = await db
      .select({ count: count() })
      .from(activities)
      .where(eq(activities.defaultLocationId, locationId));

    if ((activityStats?.count ?? 0) > 0) {
      return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "Локация используется как основная для некоторых активностей. Рекомендуется архивировать." 
      }, 409);
    }

    // Удаляем локацию
    const [deletedLocation] = await db
      .delete(locations)
      .where(eq(locations.id, locationId))
      .returning();

    if (!deletedLocation) {
      return c.json({ error: "Локация не найдена" }, 404);
    }

    console.log(`[Locations] DELETE /api/locations/:id - Локация удалена: ${deletedLocation.name}`);
    return c.json({ success: true, message: "Локация удалена" });
  } catch (error: any) {
    // Обработка ошибок foreign key constraint
    if (error?.code === "23503") {
      return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE",
        message: "Локация используется. Рекомендуется архивировать."
      }, 409);
    }
    
    console.error(`[Locations] DELETE /api/locations/:id - Ошибка:`, error);
    return c.json({ error: "Не удалось удалить локацию" }, 500);
  }
}

export async function archiveLocationHandler(c: Context) {
  try {
    const locationId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessLocation(memberId, locationId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на архивацию" }, 403);

    const [archivedLocation] = await db
      .update(locations)
      .set({ 
        isArchived: true,
        archivedAt: new Date(),
      })
      .where(eq(locations.id, locationId))
      .returning();

    if (!archivedLocation) return c.json({ error: "Локация не найдена" }, 404);

    return c.json({ success: true, message: "Локация архивирована" });
  } catch (error) {
    console.error("Error archiving location:", error);
    return c.json({ error: "Не удалось архивировать локацию" }, 500);
  }
}

