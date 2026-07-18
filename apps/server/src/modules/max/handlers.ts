import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import {
  activityAssignments,
  attendance,
  events,
  inAppNotifications,
  maxLinks,
  maxLinkTokens,
  notificationCampaigns,
  notificationDeliveries,
  organizationMembers,
  roles,
  userRelationships,
  users,
} from "@shared/schema";
import { and, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { randomBytes, createHash } from "crypto";
import { env } from "../../lib/env.js";
import { createMaxQueue } from "../../lib/queues.js";
import { formatRuDateTime } from "../../lib/datetime.js";

const db = getDb();

function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function requireMaxLinkTemplate(): string {
  const tpl = env.MAX_BOT_LINK_TEMPLATE ?? process.env.MAX_BOT_LINK_TEMPLATE;
  if (!tpl) {
    throw new Error(
      'MAX_BOT_LINK_TEMPLATE не задан. Пример: "https://max.ru/@YourBot?start={token}"'
    );
  }
  if (!tpl.includes("{token}")) {
    throw new Error('MAX_BOT_LINK_TEMPLATE должен содержать плейсхолдер "{token}".');
  }
  return tpl;
}

export async function getMaxStatusHandler(c: Context) {
  const userId = c.get("userId");
  const organizationId = c.get("organizationId");
  if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

  const [link] = await db
    .select({
      id: maxLinks.id,
      maxUserId: maxLinks.maxUserId,
      chatId: maxLinks.chatId,
      username: maxLinks.username,
      name: maxLinks.name,
    })
    .from(maxLinks)
    .where(
      and(
        eq(maxLinks.userId, userId),
        or(eq(maxLinks.organizationId, organizationId), isNull(maxLinks.organizationId)),
        isNull(maxLinks.revokedAt)
      )
    )
    .limit(1);

  return c.json(
    {
      linked: Boolean(link),
      maxUserId: link?.maxUserId ?? null,
      chatId: link?.chatId ?? null,
      username: link?.username ?? null,
      name: link?.name ?? null,
    },
    200
  );
}

export async function createMaxLinkHandler(c: Context) {
  try {
    const userId = c.get("userId");
    const organizationId = c.get("organizationId");
    if (!userId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const token = randomBytes(24).toString("base64url");
    const tokenHash = sha256Hex(token);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await db.insert(maxLinkTokens).values({
      organizationId,
      userId,
      tokenHash,
      expiresAt,
    });

    const tpl = requireMaxLinkTemplate();
    const url = tpl.replace("{token}", encodeURIComponent(token));

    return c.json({ url, expiresAt }, 200);
  } catch (error) {
    console.error("[MAX] create link - Ошибка:", error);
    const msg = error instanceof Error ? error.message : "Не удалось создать ссылку привязки MAX";
    return c.json({ error: msg }, 500);
  }
}

function requireBotApiSecret(c: Context): boolean {
  const expected = env.MAX_BOT_API_SECRET || process.env.MAX_BOT_API_SECRET;
  if (!expected) return false;
  const got = c.req.header("x-max-bot-secret");
  return got === expected;
}

export async function botLinkHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const token = String(body?.token ?? "").trim();
    const chatId = String(body?.chatId ?? "").trim();
    const maxUserId = String(body?.maxUserId ?? "").trim();
    const username = body?.username ? String(body.username) : null;
    const name = body?.name ? String(body.name) : null;

    if (!token || !chatId || !maxUserId) {
      return c.json({ error: "token/chatId/maxUserId required" }, 400);
    }

    const tokenHash = sha256Hex(token);
    const [row] = await db
      .select()
      .from(maxLinkTokens)
      .where(and(eq(maxLinkTokens.tokenHash, tokenHash), isNull(maxLinkTokens.usedAt), gt(maxLinkTokens.expiresAt, new Date())))
      .limit(1);

    if (!row) return c.json({ error: "invalid_or_expired_token" }, 400);

    await db
      .insert(maxLinks)
      .values({
        organizationId: row.organizationId ?? null,
        userId: row.userId,
        maxUserId,
        chatId,
        username,
        name,
      })
      .onConflictDoUpdate({
        target: maxLinks.maxUserId,
        set: {
          organizationId: row.organizationId ?? null,
          userId: row.userId,
          chatId,
          username,
          name,
          revokedAt: null,
        },
      });

    await db.update(maxLinkTokens).set({ usedAt: new Date() }).where(eq(maxLinkTokens.id, row.id));

    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[MAX] bot link - Ошибка:", error);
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
      .select({ userId: maxLinks.userId })
      .from(maxLinks)
      .where(and(eq(maxLinks.chatId, chatId), isNull(maxLinks.revokedAt)))
      .limit(1);

    if (!link) return c.json({ linked: false }, 200);

    const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, link.userId)).limit(1);
    const enabled = u?.profileData?.notificationPreferences?.max ?? true;

    return c.json({ linked: true, enabled }, 200);
  } catch (error) {
    console.error("[MAX] bot status - Ошибка:", error);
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
      .select({ userId: maxLinks.userId })
      .from(maxLinks)
      .where(and(eq(maxLinks.chatId, chatId), isNull(maxLinks.revokedAt)))
      .limit(1);

    if (!link) return c.json({ error: "not_linked" }, 400);

    const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, link.userId)).limit(1);
    const merged = {
      ...(u?.profileData ?? {}),
      notificationPreferences: {
        ...(u?.profileData?.notificationPreferences ?? {}),
        ...(enabled === undefined ? {} : { max: enabled }),
      },
    };

    await db.update(users).set({ profileData: merged }).where(eq(users.id, link.userId));

    return c.json(
      {
        linked: true,
        enabled: merged.notificationPreferences?.max ?? true,
      },
      200
    );
  } catch (error) {
    console.error("[MAX] bot preferences - Ошибка:", error);
    return c.json({ error: "preferences_failed" }, 500);
  }
}

export async function botRevokeHandler(c: Context) {
  try {
    if (!requireBotApiSecret(c)) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.json();
    const chatId = String(body?.chatId ?? "").trim();
    if (!chatId) return c.json({ error: "chatId required" }, 400);

    await db.update(maxLinks).set({ revokedAt: new Date() }).where(eq(maxLinks.chatId, chatId));
    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[MAX] bot revoke - Ошибка:", error);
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
      .select({ userId: maxLinks.userId, organizationId: maxLinks.organizationId })
      .from(maxLinks)
      .where(and(eq(maxLinks.chatId, chatId), isNull(maxLinks.revokedAt)))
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
        and(eq(organizationMembers.organizationId, row.organizationId), eq(organizationMembers.isActive, true), inArray(roles.name, ["Admin", "Owner"]))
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
        channel: "max",
        message: text,
        metadata: { attendanceId, eventId: row.eventId, kind: type },
      })
      .returning();

    const maxQueue = createMaxQueue();
    const maxJobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];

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
      const maxEnabled = u?.profileData?.notificationPreferences?.max ?? true;
      if (!maxEnabled) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId: row.organizationId,
          userId,
          channel: "max",
          status: "skipped",
          error: "max disabled by user preferences",
        });
        continue;
      }

      // org-specific first, then global
      const [linkOrg] = await db
        .select({ chatId: maxLinks.chatId })
        .from(maxLinks)
        .where(and(eq(maxLinks.userId, userId), eq(maxLinks.organizationId, row.organizationId), isNull(maxLinks.revokedAt)))
        .limit(1);

      const [linkGlobal] = linkOrg
        ? [null]
        : await db
            .select({ chatId: maxLinks.chatId })
            .from(maxLinks)
            .where(and(eq(maxLinks.userId, userId), isNull(maxLinks.organizationId), isNull(maxLinks.revokedAt)))
            .limit(1);

      const recipientLink = linkOrg ?? linkGlobal;
      if (!recipientLink?.chatId) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId: row.organizationId,
          userId,
          channel: "max",
          status: "skipped",
          error: "max not linked",
        });
        continue;
      }

      const [delivery] = await db
        .insert(notificationDeliveries)
        .values({
          campaignId: campaign.id,
          organizationId: row.organizationId,
          userId,
          channel: "max",
          status: "queued",
        })
        .returning();

      maxJobs.push({ deliveryId: delivery.id, chatId: recipientLink.chatId, text });
    }

    await Promise.all(
      maxJobs.map((j) =>
        (maxQueue as any).add(
          "send",
          { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
          { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
        )
      )
    );

    return c.json({ success: true }, 200);
  } catch (error) {
    console.error("[MAX] bot attendance-response - Ошибка:", error);
    return c.json({ error: "attendance_response_failed" }, 500);
  }
}


