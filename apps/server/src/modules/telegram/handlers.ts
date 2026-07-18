import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import {
  activityAssignments,
  attendance,
  events,
  inAppNotifications,
  notificationCampaigns,
  notificationDeliveries,
  organizationMembers,
  organizations,
  roles,
  telegramLinks,
  telegramLinkTokens,
  userRelationships,
  users,
} from "@shared/schema";
import { and, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { randomBytes, createHash } from "crypto";
import { env } from "../../lib/env.js";
import { requireTelegramBotUsername, telegramSendMessage } from "../../lib/telegram-api.js";
import { createTelegramQueue } from "../../lib/queues.js";
import { formatRuDateTime } from "../../lib/datetime.js";

const db = getDb();

function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function getTelegramStatusHandler(c: Context) {
  const userId = c.get("userId");
  const organizationId = c.get("organizationId");
  if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

  const [link] = await db
    .select({ id: telegramLinks.id, chatId: telegramLinks.chatId, username: telegramLinks.username })
    .from(telegramLinks)
    .where(
      and(
        eq(telegramLinks.userId, userId),
        or(eq(telegramLinks.organizationId, organizationId), isNull(telegramLinks.organizationId)),
        isNull(telegramLinks.revokedAt)
      )
    )
    .limit(1);

  return c.json(
    {
      linked: Boolean(link),
      chatId: link?.chatId ?? null,
      username: link?.username ?? null,
    },
    200
  );
}

export async function createTelegramLinkHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const botUsername = requireTelegramBotUsername();

    const token = randomBytes(24).toString("base64url");
    const tokenHash = sha256Hex(token);

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await db.insert(telegramLinkTokens).values({
      organizationId,
      userId,
      tokenHash,
      expiresAt,
    });

    const url = `https://t.me/${botUsername}?start=${token}`;

    return c.json({ url, expiresAt }, 200);
  } catch (error) {
    console.error("[Telegram] create link - Ошибка:", error);
    return c.json({ error: "Не удалось создать ссылку привязки Telegram" }, 500);
  }
}

export async function telegramWebhookHandler(c: Context) {
  try {
    const secret = c.req.param("secret");
    if (!env.TELEGRAM_WEBHOOK_SECRET || secret !== env.TELEGRAM_WEBHOOK_SECRET) {
      return c.json({ ok: false }, 403);
    }

    const update = await c.req.json();
    const message = update?.message ?? update?.edited_message;
    const text: string | undefined = message?.text;
    const chatId = message?.chat?.id;
    const username: string | undefined = message?.from?.username ?? message?.chat?.username;

    if (!chatId || !text) {
      return c.json({ ok: true }, 200);
    }

    // ожидаем: /start <token>
    const match = text.match(/^\/start(?:\s+(.+))?$/);
    if (!match) {
      return c.json({ ok: true }, 200);
    }

    const token = (match[1] ?? "").trim();
    if (!token) {
      await telegramSendMessage({
        chatId: String(chatId),
        text: "Чтобы привязать аккаунт, нажмите кнопку «Привязать Telegram» на сайте и перейдите по ссылке.",
      });
      return c.json({ ok: true }, 200);
    }

    const tokenHash = sha256Hex(token);

    const [row] = await db
      .select()
      .from(telegramLinkTokens)
      .where(
        and(
          eq(telegramLinkTokens.tokenHash, tokenHash),
          isNull(telegramLinkTokens.usedAt),
          gt(telegramLinkTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!row) {
      await telegramSendMessage({
        chatId: String(chatId),
        text: "Ссылка привязки недействительна или истекла. Создайте новую ссылку в профиле на сайте.",
      });
      return c.json({ ok: true }, 200);
    }

    // 1) upsert telegram_links
    await db
      .insert(telegramLinks)
      .values({
        organizationId: row.organizationId ?? null,
        userId: row.userId,
        chatId: String(chatId),
        username: username ?? null,
      })
      .onConflictDoUpdate({
        target: telegramLinks.chatId,
        set: {
          organizationId: row.organizationId ?? null,
          userId: row.userId,
          username: username ?? null,
          revokedAt: null,
        },
      });

    // 2) пометить токен использованным
    await db
      .update(telegramLinkTokens)
      .set({ usedAt: new Date() })
      .where(eq(telegramLinkTokens.id, row.id));

    await telegramSendMessage({
      chatId: String(chatId),
      text: "✅ Telegram успешно привязан. Теперь вы будете получать уведомления.",
    });

    return c.json({ ok: true }, 200);
  } catch (error) {
    console.error("[Telegram] webhook - Ошибка:", error);
    return c.json({ ok: false }, 200);
  }
}

function requireBotApiSecret(c: Context): boolean {
  const expected = env.TELEGRAM_BOT_API_SECRET || env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected) return false;
  const got = c.req.header("x-telegram-bot-secret");
  return got === expected;
}

export async function botLinkHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const token = String(body?.token ?? "").trim();
    const chatId = String(body?.chatId ?? "").trim();
    const username = body?.username ? String(body.username) : null;

    if (!token || !chatId) return c.json({ error: "token/chatId required" }, 400);

    const tokenHash = sha256Hex(token);
    const [row] = await db
      .select()
      .from(telegramLinkTokens)
      .where(and(eq(telegramLinkTokens.tokenHash, tokenHash), isNull(telegramLinkTokens.usedAt), gt(telegramLinkTokens.expiresAt, new Date())))
      .limit(1);

    if (!row) return c.json({ error: "invalid_or_expired_token" }, 400);

    await db
      .insert(telegramLinks)
      .values({
        organizationId: row.organizationId ?? null,
        userId: row.userId,
        chatId,
        username,
      })
      .onConflictDoUpdate({
        target: telegramLinks.chatId,
        set: {
          organizationId: row.organizationId ?? null,
          userId: row.userId,
          username,
          revokedAt: null,
        },
      });

    await db.update(telegramLinkTokens).set({ usedAt: new Date() }).where(eq(telegramLinkTokens.id, row.id));

    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[Telegram] bot link - Ошибка:", error);
    return c.json({ error: "link_failed" }, 500);
  }
}

export async function botStatusHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const chatId = String(body?.chatId ?? "").trim();
    if (!chatId) return c.json({ error: "chatId required" }, 400);

    const [link] = await db
      .select({ userId: telegramLinks.userId })
      .from(telegramLinks)
      .where(and(eq(telegramLinks.chatId, chatId), isNull(telegramLinks.revokedAt)))
      .limit(1);

    if (!link) return c.json({ linked: false }, 200);

    const [u] = await db
      .select({ profileData: users.profileData })
      .from(users)
      .where(eq(users.id, link.userId))
      .limit(1);

    const enabled = u?.profileData?.notificationPreferences?.telegram ?? true;
    return c.json({ linked: true, enabled }, 200);
  } catch (error) {
    console.error("[Telegram] bot status - Ошибка:", error);
    return c.json({ error: "status_failed" }, 500);
  }
}

export async function botPreferencesHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const chatId = String(body?.chatId ?? "").trim();
    const enabled = body?.enabled === undefined ? undefined : Boolean(body?.enabled);
    if (!chatId) return c.json({ error: "chatId required" }, 400);

    const [link] = await db
      .select({ userId: telegramLinks.userId })
      .from(telegramLinks)
      .where(and(eq(telegramLinks.chatId, chatId), isNull(telegramLinks.revokedAt)))
      .limit(1);

    if (!link) return c.json({ error: "not_linked" }, 400);

    const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, link.userId)).limit(1);
    const merged = {
      ...(u?.profileData ?? {}),
      notificationPreferences: {
        ...(u?.profileData?.notificationPreferences ?? {}),
        ...(enabled === undefined ? {} : { telegram: enabled }),
      },
    };

    await db.update(users).set({ profileData: merged }).where(eq(users.id, link.userId));

    return c.json(
      {
        linked: true,
        enabled: merged.notificationPreferences?.telegram ?? true,
      },
      200
    );
  } catch (error) {
    console.error("[Telegram] bot preferences - Ошибка:", error);
    return c.json({ error: "preferences_failed" }, 500);
  }
}

export async function botRevokeHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const chatId = String(body?.chatId ?? "").trim();
    if (!chatId) return c.json({ error: "chatId required" }, 400);

    await db.update(telegramLinks).set({ revokedAt: new Date() }).where(eq(telegramLinks.chatId, chatId));
    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[Telegram] bot revoke - Ошибка:", error);
    return c.json({ error: "revoke_failed" }, 500);
  }
}

export async function botAttendanceResponseHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const chatId = String(body?.chatId ?? "").trim();
    const attendanceId = String(body?.attendanceId ?? "").trim();
    const type = String(body?.type ?? "").trim(); // illness|late|ok

    if (!chatId || !attendanceId || !type) return c.json({ error: "chatId/attendanceId/type required" }, 400);
    if (!["illness", "late", "ok"].includes(type)) return c.json({ error: "invalid type" }, 400);

    // 1) chatId -> userId
    const [link] = await db
      .select({ userId: telegramLinks.userId, organizationId: telegramLinks.organizationId })
      .from(telegramLinks)
      .where(and(eq(telegramLinks.chatId, chatId), isNull(telegramLinks.revokedAt)))
      .limit(1);

    if (!link) return c.json({ error: "not_linked" }, 400);

    // 2) attendance + event + student user
    const [row] = await db
      .select({
        organizationId: events.organizationId,
        eventId: events.id,
        eventTitle: events.title,
        eventStart: events.startTime,
        activityId: events.activityId,
        eventStaff: events.eventStaff,
        attendanceId: attendance.id,
        attendanceStatus: attendance.status,
        studentMemberId: attendance.studentId,
        studentUserId: organizationMembers.userId,
        studentName: users.fullName,
      })
      .from(attendance)
      .innerJoin(events, eq(attendance.eventId, events.id))
      .innerJoin(organizationMembers, eq(attendance.studentId, organizationMembers.id))
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(eq(attendance.id, attendanceId))
      .limit(1);

    if (!row) return c.json({ error: "attendance_not_found" }, 404);

    // 3) access: student or parent
    const isStudent = link.userId === row.studentUserId;
    let isParent = false;
    if (!isStudent) {
      const [rel] = await db
        .select()
        .from(userRelationships)
        .where(and(eq(userRelationships.parentId, link.userId), eq(userRelationships.childId, row.studentUserId)))
        .limit(1);
      isParent = Boolean(rel);
    }
    if (!isStudent && !isParent) return c.json({ error: "forbidden" }, 403);

    // ok -> ничего не рассылаем
    if (type === "ok") return c.json({ success: true }, 200);

    // 4) update attendance status (best-effort): illness->warned, late->late (только если было booked)
    const newStatus = type === "illness" ? ("warned" as const) : ("late" as const);
    if (row.attendanceStatus === "booked") {
      await db.update(attendance).set({ status: newStatus, updatedAt: new Date() }).where(eq(attendance.id, attendanceId));
    }

    // 5) recipients: trainers + admins/owner
    const recipientUserIds = new Set<string>();

    const adminRows = await db
      .select({ userId: organizationMembers.userId })
      .from(organizationMembers)
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.organizationId, row.organizationId),
          eq(organizationMembers.isActive, true),
          inArray(roles.name, ["Admin", "Owner"])
        )
      );
    adminRows.forEach((a) => recipientUserIds.add(a.userId));

    const trainerMemberIds = new Set<string>();
    const staff = (row.eventStaff ?? []) as Array<{ memberId?: string | null }>;
    staff.forEach((s) => {
      if (s?.memberId) trainerMemberIds.add(s.memberId);
    });
    if (trainerMemberIds.size === 0 && row.activityId) {
      const assigned = await db
        .select({ memberId: activityAssignments.memberId })
        .from(activityAssignments)
        .where(and(eq(activityAssignments.activityId, row.activityId), isNotNull(activityAssignments.memberId)));
      assigned.forEach((x) => {
        if (x.memberId) trainerMemberIds.add(x.memberId);
      });
    }
    if (trainerMemberIds.size > 0) {
      const trainers = await db
        .select({ userId: organizationMembers.userId })
        .from(organizationMembers)
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(
          and(
            eq(organizationMembers.organizationId, row.organizationId),
            eq(organizationMembers.isActive, true),
            inArray(organizationMembers.id, Array.from(trainerMemberIds)),
            eq(roles.name, "Trainer")
          )
        );
      trainers.forEach((t) => recipientUserIds.add(t.userId));
    }

    const text =
      `${type === "illness" ? "🤒 Болезнь" : "⏳ Опоздание"}\n` +
      `Ученик: ${row.studentName}\n` +
      `Занятие: ${row.eventTitle}\n` +
      `Время: ${formatRuDateTime(row.eventStart)}`;

    const [campaign] = await db
      .insert(notificationCampaigns)
      .values({
        organizationId: row.organizationId,
        createdByMemberId: null,
        type: "attendance_report",
        recipientGroup: "custom",
        channel: "telegram",
        message: text,
        metadata: { attendanceId, eventId: row.eventId, kind: type },
      })
      .returning();

    const telegramQueue = createTelegramQueue();
    const telegramJobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];

    for (const userId of recipientUserIds) {
      await db.insert(inAppNotifications).values({
        organizationId: row.organizationId,
        userId,
        type: type === "illness" ? "attendance_illness" : "attendance_late",
        title: type === "illness" ? "Ученик сообщил о болезни" : "Ученик сообщил об опоздании",
        message: text,
        actionUrl: `/classes/${row.eventId}/attendance`,
        metadata: { attendanceId, eventId: row.eventId },
      });

      const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);
      const telegramEnabled = u?.profileData?.notificationPreferences?.telegram ?? true;
      if (!telegramEnabled) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId: row.organizationId,
          userId,
          channel: "telegram",
          status: "skipped",
          error: "telegram disabled by user preferences",
        });
        continue;
      }

      const [tg] = await db
        .select({ chatId: telegramLinks.chatId })
        .from(telegramLinks)
        .where(and(eq(telegramLinks.userId, userId), isNull(telegramLinks.revokedAt)))
        .limit(1);

      if (!tg?.chatId) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId: row.organizationId,
          userId,
          channel: "telegram",
          status: "skipped",
          error: "telegram not linked",
        });
        continue;
      }

      const [delivery] = await db
        .insert(notificationDeliveries)
        .values({
          campaignId: campaign.id,
          organizationId: row.organizationId,
          userId,
          channel: "telegram",
          status: "queued",
        })
        .returning();

      telegramJobs.push({ deliveryId: delivery.id, chatId: tg.chatId, text });
    }

    await Promise.all(
      telegramJobs.map((j) =>
        (telegramQueue as any).add(
          "send",
          { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
          { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
        )
      )
    );

    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[Telegram] bot attendance-response - Ошибка:", error);
    return c.json({ error: "attendance_response_failed" }, 500);
  }
}


