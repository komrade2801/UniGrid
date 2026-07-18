import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import { organizationMembers, roles, userRelationships, users } from "@shared/schema";
import { and, eq, sql, inArray } from "drizzle-orm";
import { hash, verify } from "argon2";
import type { UpdateMyNotificationPreferencesDto, UpdateMyProfileDto, ChangeMyPasswordDto, UpdateMenuVisibilityDto } from "./dto.js";

const db = getDb();

export async function getMyChildrenHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const [me] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);
    const prefs = me?.profileData?.notificationPreferences ?? {};
    const childPrefs = (prefs as any)?.childNotifications as Record<string, boolean> | undefined;

    const childRows = await db
      .select({ childId: userRelationships.childId })
      .from(userRelationships)
      .where(eq(userRelationships.parentId, userId));
    const childUserIds = Array.from(new Set(childRows.map((r) => r.childId)));

    if (childUserIds.length === 0) return c.json({ items: [] }, 200);

    // Показываем только детей, которые есть в текущей организации как ученики
    const rows = await db
      .select({
        userId: users.id,
        name: users.fullName,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.isActive, true),
          inArray(organizationMembers.userId, childUserIds),
          eq(roles.name, "Student")
        )
      )
      .limit(100);

    return c.json(
      {
        items: rows.map((r) => ({
          userId: r.userId,
          name: r.name,
          subscribed: childPrefs?.[r.userId] !== false,
        })),
      },
      200
    );
  } catch (error) {
    console.error("[Profile] get children - Ошибка:", error);
    return c.json({ error: "Не удалось получить список детей" }, 500);
  }
}

export async function updateMyNotificationPreferencesHandler(c: Context) {
  try {
    const userId = c.get("userId");
    if (!userId) return c.json({ error: "Не авторизован" }, 401);

    const patch = c.req.valid("json") as UpdateMyNotificationPreferencesDto;

    const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);

    const prevPrefs = u?.profileData?.notificationPreferences ?? {};
    const nextChildNotifications = patch.childNotifications
      ? {
          ...(prevPrefs as any)?.childNotifications,
          ...patch.childNotifications,
        }
      : (prevPrefs as any)?.childNotifications;

    // не даём shallow-merge затереть childNotifications целиком
    const { childNotifications, ...restPatch } = patch as any;

    const merged = {
      ...(u?.profileData ?? {}),
      notificationPreferences: {
        ...prevPrefs,
        ...restPatch,
        ...(patch.childNotifications ? { childNotifications: nextChildNotifications } : {}),
      },
    };

    await db.update(users).set({ profileData: merged }).where(eq(users.id, userId));

    return c.json({ success: true, notificationPreferences: merged.notificationPreferences }, 200);
  } catch (error) {
    console.error("[Profile] update notificationPreferences - Ошибка:", error);
    return c.json({ error: "Не удалось обновить настройки уведомлений" }, 500);
  }
}

/**
 * Обновление видимости разделов в навигации (интерфейс)
 * PATCH /api/profile/menu-visibility
 */
export async function updateMyMenuVisibilityHandler(c: Context) {
  try {
    const userId = c.get("userId");
    if (!userId) return c.json({ error: "Не авторизован" }, 401);

    const patch = c.req.valid("json") as UpdateMenuVisibilityDto;

    const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);
    const merged = {
      ...(u?.profileData ?? {}),
      menuVisibility: {
        ...(u?.profileData?.menuVisibility ?? {}),
        ...patch,
      },
    };

    await db.update(users).set({ profileData: merged }).where(eq(users.id, userId));

    return c.json({ success: true, menuVisibility: merged.menuVisibility }, 200);
  } catch (error) {
    console.error("[Profile] update menuVisibility - Ошибка:", error);
    return c.json({ error: "Не удалось сохранить настройки видимости меню" }, 500);
  }
}

/**
 * Обновление собственного профиля
 * PATCH /api/profile
 */
export async function updateMyProfileHandler(c: Context) {
  try {
    const userId = c.get("userId");
    if (!userId) return c.json({ error: "Не авторизован" }, 401);

    const validatedData = c.req.valid("json") as UpdateMyProfileDto;

    // Получаем текущего пользователя
    const [currentUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!currentUser) {
      return c.json({ error: "Пользователь не найден" }, 404);
    }

    const updateData: Partial<typeof users.$inferInsert> = {};

    // Обновление fullName
    if (validatedData.fullName !== undefined) {
      updateData.fullName = validatedData.fullName;
    }

    // Обновление email с проверкой уникальности
    if (validatedData.email !== undefined) {
      // Если email пустой или null, не обновляем
      if (validatedData.email !== null && validatedData.email !== "") {
        // Проверяем уникальность email (исключая текущего пользователя)
        const [existingUser] = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.email, validatedData.email),
              sql`${users.id} != ${userId}`
            )
          )
          .limit(1);

        if (existingUser) {
          return c.json({ error: "Email уже используется другим пользователем" }, 409);
        }

        updateData.email = validatedData.email;
      } else {
        // Если передан null или пустая строка, устанавливаем null
        updateData.email = null;
      }
    }

    // Обновление phone
    if (validatedData.phone !== undefined) {
      updateData.phone = validatedData.phone || null;
    }

    // Обновление bio в profileData
    if (validatedData.bio !== undefined) {
      const currentProfileData = currentUser.profileData || {};
      updateData.profileData = {
        ...currentProfileData,
        bio: validatedData.bio || undefined,
      };
    }

    // Выполняем обновление только если есть что обновлять
    if (Object.keys(updateData).length > 0) {
      await db.update(users).set(updateData).where(eq(users.id, userId));
    }

    // Получаем обновленного пользователя
    const [updatedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    return c.json({ success: true, user: updatedUser }, 200);
  } catch (error) {
    console.error("[Profile] update profile - Ошибка:", error);
    return c.json({ error: "Не удалось обновить профиль" }, 500);
  }
}

/**
 * Смена пароля текущего пользователя
 * PATCH /api/profile/password
 */
export async function changeMyPasswordHandler(c: Context) {
  try {
    const userId = c.get("userId");
    if (!userId) return c.json({ error: "Не авторизован" }, 401);

    const validatedData = c.req.valid("json") as ChangeMyPasswordDto;

    // Получаем текущего пользователя
    const [currentUser] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!currentUser || !currentUser.passwordHash) {
      return c.json({ error: "Пользователь не найден" }, 404);
    }

    // Проверяем текущий пароль
    try {
      const isValid = await verify(currentUser.passwordHash, validatedData.currentPassword);
      if (!isValid) {
        return c.json({ error: "Неверный текущий пароль" }, 400);
      }
    } catch (error) {
      return c.json({ error: "Неверный текущий пароль" }, 400);
    }

    // Хешируем новый пароль
    const newPasswordHash = await hash(validatedData.newPassword);

    // Обновляем пароль
    await db
      .update(users)
      .set({ passwordHash: newPasswordHash })
      .where(eq(users.id, userId));

    return c.json({ success: true, message: "Пароль успешно изменен" }, 200);
  } catch (error) {
    console.error("[Profile] change password - Ошибка:", error);
    return c.json({ error: "Не удалось изменить пароль" }, 500);
  }
}
