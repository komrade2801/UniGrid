import type { Context } from "hono";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { organizations } from "@shared/schema";
import { eq } from "drizzle-orm";
import { updateOrganizationSettingsDto } from "./dto.js";
import { getMemberWithPermissions } from "../../lib/access-control.js";

const db = getDb();

/**
 * GET /api/organizations
 * Получить данные текущей организации
 */
export async function getOrganizationHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    console.log(`[Organizations] GET /api/organizations - memberId: ${memberId}, organizationId: ${organizationId}`);

    if (!memberId || !organizationId) {
      console.error(`[Organizations] GET /api/organizations - Не авторизован: memberId=${memberId}, organizationId=${organizationId}`);
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверяем права на просмотр настроек
    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.settings?.view) {
      console.error(`[Organizations] GET /api/organizations - Нет прав на просмотр настроек для memberId: ${memberId}`);
      return c.json({ error: "Нет прав на просмотр настроек организации" }, 403);
    }

    // Получаем организацию
    const [organization] = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        settings: organizations.settings,
        createdAt: organizations.createdAt,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    if (!organization) {
      console.error(`[Organizations] GET /api/organizations - Организация не найдена: ${organizationId}`);
      return c.json({ error: "Организация не найдена" }, 404);
    }

    console.log(`[Organizations] GET /api/organizations - Организация найдена: ${organization.name}`);
    return c.json(organization);
  } catch (error) {
    console.error("[Organizations] GET /api/organizations - Ошибка:", error);
    return c.json({ error: "Не удалось получить данные организации" }, 500);
  }
}

/**
 * PATCH /api/organizations
 * Обновить настройки организации
 */
export async function updateOrganizationHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    console.log(`[Organizations] PATCH /api/organizations - memberId: ${memberId}, organizationId: ${organizationId}`);

    if (!memberId || !organizationId) {
      console.error(`[Organizations] PATCH /api/organizations - Не авторизован: memberId=${memberId}, organizationId=${organizationId}`);
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверяем права на редактирование настроек
    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.settings?.editOrganization) {
      console.error(`[Organizations] PATCH /api/organizations - Нет прав на редактирование настроек для memberId: ${memberId}`);
      return c.json({ error: "Нет прав на редактирование настроек организации" }, 403);
    }

    // zValidator уже проверил данные, но мы все равно читаем из body для совместимости
    // Если валидация не прошла, запрос не дошел бы до этого места
    const body = await c.req.json();
    console.log("[Organizations] PATCH /api/organizations - Полученные данные:", JSON.stringify(body, null, 2));
    
    // Парсим данные (zValidator уже проверил, но для безопасности делаем еще раз)
    const validatedData = updateOrganizationSettingsDto.parse(body);

    // Получаем текущую организацию
    const [currentOrg] = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        settings: organizations.settings,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    if (!currentOrg) {
      console.error(`[Organizations] PATCH /api/organizations - Организация не найдена: ${organizationId}`);
      return c.json({ error: "Организация не найдена" }, 404);
    }

    // Подготавливаем данные для обновления
    const updateData: {
      name?: string;
      settings?: any;
    } = {};

    // Обновляем название, если указано
    if (validatedData.name !== undefined) {
      updateData.name = validatedData.name;
    }

    // Обновляем настройки (слияние с существующими)
    if (validatedData.settings !== undefined) {
      const currentSettings = currentOrg.settings || { currency: "RUB" };
      
      // Глубокое слияние настроек
      const mergedSettings = {
        ...currentSettings,
        ...validatedData.settings,
        // Обязательные поля всегда обновляются, если переданы
        timezone: validatedData.settings.timezone ?? currentSettings.timezone,
        // Специальная обработка вложенных объектов
        workingHours: validatedData.settings.workingHours 
          ? { ...(currentSettings.workingHours || {}), ...validatedData.settings.workingHours }
          : (currentSettings.workingHours || { start: "08:00", end: "22:00" }),
        menuConfig: validatedData.settings.menuConfig
          ? { ...(currentSettings.menuConfig || {}), ...validatedData.settings.menuConfig }
          : currentSettings.menuConfig,
        branding: validatedData.settings.branding
          ? { ...(currentSettings.branding || {}), ...validatedData.settings.branding }
          : currentSettings.branding,
        notifications: validatedData.settings.notifications
          ? { ...(currentSettings.notifications || {}), ...validatedData.settings.notifications }
          : currentSettings.notifications,
      };

      // Очищаем пустые строки (преобразуем в undefined)
      if (mergedSettings.email === "") mergedSettings.email = undefined;
      if (mergedSettings.phone === "") mergedSettings.phone = undefined;
      if (mergedSettings.address === "") mergedSettings.address = undefined;
      if (mergedSettings.branding?.logoUrl === "") {
        if (mergedSettings.branding) {
          mergedSettings.branding.logoUrl = undefined;
        }
      }

      updateData.settings = mergedSettings;
    }

    // Обновляем организацию
    await db
      .update(organizations)
      .set(updateData)
      .where(eq(organizations.id, organizationId));

    // Получаем обновленную организацию
    const [updatedOrg] = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        settings: organizations.settings,
        createdAt: organizations.createdAt,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    console.log(`[Organizations] PATCH /api/organizations - Настройки обновлены для организации: ${updatedOrg?.name}`);
    return c.json(updatedOrg);
  } catch (error: any) {
    console.error("[Organizations] PATCH /api/organizations - Ошибка:", error);
    console.error("[Organizations] PATCH /api/organizations - Детали ошибки:", JSON.stringify(error, null, 2));
    
    // Обработка ошибок валидации Zod
    if (error instanceof z.ZodError) {
      console.error("[Organizations] Ошибка валидации:", error.errors);
      return c.json({ 
        error: "Ошибка валидации данных", 
        details: error.errors,
        message: error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')
      }, 400);
    }

    return c.json({ error: "Не удалось обновить настройки организации", details: error.message }, 500);
  }
}
