import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import { inAppNotifications } from "@shared/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";

const db = getDb();

export async function listInAppNotificationsHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const limit = Math.min(Number(c.req.query("limit") ?? 50), 200);
    const offset = Math.max(Number(c.req.query("offset") ?? 0), 0);
    const unreadOnly = c.req.query("unreadOnly");

    const conditions = [eq(inAppNotifications.organizationId, organizationId), eq(inAppNotifications.userId, userId)];
    if (unreadOnly === "true") conditions.push(isNull(inAppNotifications.readAt));

    const items = await db
      .select()
      .from(inAppNotifications)
      .where(and(...conditions))
      .orderBy(desc(inAppNotifications.createdAt))
      .limit(limit)
      .offset(offset);

    return c.json({ items }, 200);
  } catch (error) {
    console.error("[InAppNotifications] list - Ошибка:", error);
    return c.json({ error: "Не удалось получить уведомления" }, 500);
  }
}

export async function getUnreadCountHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(inAppNotifications)
      .where(
        and(eq(inAppNotifications.organizationId, organizationId), eq(inAppNotifications.userId, userId), isNull(inAppNotifications.readAt))
      );

    return c.json({ unread: row?.count ?? 0 }, 200);
  } catch (error) {
    console.error("[InAppNotifications] unread count - Ошибка:", error);
    return c.json({ error: "Не удалось получить количество непрочитанных" }, 500);
  }
}

export async function markNotificationReadHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    const id = c.req.param("id");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    await db
      .update(inAppNotifications)
      .set({ readAt: new Date() })
      .where(and(eq(inAppNotifications.id, id), eq(inAppNotifications.organizationId, organizationId), eq(inAppNotifications.userId, userId)));

    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[InAppNotifications] mark read - Ошибка:", error);
    return c.json({ error: "Не удалось отметить уведомление прочитанным" }, 500);
  }
}

export async function markAllReadHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    await db
      .update(inAppNotifications)
      .set({ readAt: new Date() })
      .where(and(eq(inAppNotifications.organizationId, organizationId), eq(inAppNotifications.userId, userId), isNull(inAppNotifications.readAt)));

    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[InAppNotifications] mark all read - Ошибка:", error);
    return c.json({ error: "Не удалось отметить уведомления прочитанными" }, 500);
  }
}

