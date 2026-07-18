import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import {
  notificationCampaigns,
  notificationDeliveries,
  inAppNotifications,
  participantGroups,
  participantGroupMembers,
  events,
  organizationMembers,
  organizations,
  roles,
  telegramLinks,
  maxLinks,
  activities,
  activityAssignments,
  userRelationships,
  users,
} from "@shared/schema";
import { and, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getMemberWithPermissions } from "../../lib/access-control.js";
import { createMaxQueue, createNotificationsQueue, createTelegramQueue } from "../../lib/queues.js";
import type { SendNotificationDto, UpdateNotificationsSettingsDto } from "./dto.js";
import { formatRuDateTime } from "../../lib/datetime.js";

const db = getDb();

function classReminderJobId(eventId: string) {
  return `class-reminder-${eventId}`;
}

function legacyClassReminderJobId(eventId: string) {
  return `class-reminder-60m-${eventId}`;
}

async function unscheduleClassReminderForEvent(eventId: string) {
  const q = createNotificationsQueue();
  const job = await q.getJob(classReminderJobId(eventId));
  if (job) await job.remove();
  const legacyJob = await q.getJob(legacyClassReminderJobId(eventId));
  if (legacyJob) await legacyJob.remove();
}

async function scheduleClassReminderForEvent(args: {
  organizationId: string;
  eventId: string;
  startTime: Date;
  hoursBefore: number;
}) {
  const sendAt = args.startTime.getTime() - args.hoursBefore * 60 * 60 * 1000;
  const delay = sendAt - Date.now();
  if (delay <= 0) return;

  const q = createNotificationsQueue();
  await q.add(
    "class_reminder",
    { type: "class_reminder", organizationId: args.organizationId, eventId: args.eventId, hoursBefore: args.hoursBefore },
    {
      delay,
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      jobId: classReminderJobId(args.eventId),
      removeOnComplete: 1000,
      removeOnFail: 5000,
    }
  );
}

function mapRecipientToRoleNames(recipient: SendNotificationDto["recipient"]): string[] | null {
  switch (recipient) {
    case "all":
      return null;
    case "students":
      return ["Student"];
    case "parents":
      return ["Parent"];
    case "trainers":
      return ["Trainer"];
    case "admins":
      return ["Admin", "Owner"];
  }
}

function mapRecipientToDbEnum(recipient: SendNotificationDto["recipient"]) {
  return recipient;
}

type NotificationGroupItem = {
  id: string;
  name: string;
};

async function listNotificationGroupsForMember(opts: {
  memberId: string;
  organizationId: string;
  roleName: string | null | undefined;
}): Promise<NotificationGroupItem[]> {
  const { memberId, organizationId, roleName } = opts;

  // Админ/Owner: все группы учеников в организации
  if (roleName === "Owner" || roleName === "Admin") {
    const groups = await db
      .select({ id: participantGroups.id, name: participantGroups.name })
      .from(participantGroups)
      .where(
        and(
          eq(participantGroups.organizationId, organizationId),
          eq(participantGroups.type, "students"),
          eq(participantGroups.isArchived, false)
        )
      )
      .orderBy(participantGroups.name);
    return groups;
  }

  // Тренер (и все остальные, у кого scope не all): только группы, привязанные к его занятиям
  const activityIdsRows = await db
    .select({ activityId: activityAssignments.activityId })
    .from(activityAssignments)
    .innerJoin(activities, eq(activityAssignments.activityId, activities.id))
    .where(
      and(
        eq(activityAssignments.memberId, memberId),
        eq(activities.organizationId, organizationId),
        eq(activities.isArchived, false)
      )
    );

  const activityIds = Array.from(new Set(activityIdsRows.map((r) => r.activityId)));
  if (activityIds.length === 0) return [];

  const groupsRows = await db
    .select({
      id: participantGroups.id,
      name: participantGroups.name,
    })
    .from(activityAssignments)
    .innerJoin(activities, eq(activityAssignments.activityId, activities.id))
    .innerJoin(participantGroups, eq(activityAssignments.participantGroupId, participantGroups.id))
    .where(
      and(
        inArray(activityAssignments.activityId, activityIds),
        eq(activities.organizationId, organizationId),
        eq(participantGroups.organizationId, organizationId),
        eq(participantGroups.type, "students"),
        eq(participantGroups.isArchived, false)
      )
    );

  // дедупликация на всякий случай
  const seen = new Set<string>();
  const unique = groupsRows.filter((g) => {
    if (seen.has(g.id)) return false;
    seen.add(g.id);
    return true;
  });
  unique.sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return unique;
}

export async function getNotificationGroupsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.notifications?.send) {
      return c.json({ error: "Нет прав на отправку уведомлений" }, 403);
    }

    const items = await listNotificationGroupsForMember({
      memberId,
      organizationId,
      roleName: member.role?.name,
    });

    return c.json({ items }, 200);
  } catch (error) {
    console.error("[Notifications] groups - Ошибка:", error);
    return c.json({ error: "Не удалось получить список групп" }, 500);
  }
}

export async function sendNotificationHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.notifications?.send) {
      return c.json({ error: "Нет прав на отправку уведомлений" }, 403);
    }

    const body = c.req.valid("json") as SendNotificationDto;
    const { recipient, message } = body;
    const groupIds = Array.from(new Set((body.groupIds ?? []).filter(Boolean)));

    // Для тренера выбор группы обязателен (иначе он сможет слать "всем ученикам организации")
    if (member.role?.name === "Trainer" && groupIds.length === 0) {
      return c.json({ error: "Выберите группу для отправки уведомления" }, 400);
    }

    // Автор уведомления (для ручных рассылок)
    const [sender] = await db
      .select({
        fullName: users.fullName,
        login: users.login,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(eq(organizationMembers.id, memberId), eq(organizationMembers.organizationId, organizationId)))
      .limit(1);

    const senderName = sender?.fullName || sender?.login || "Неизвестный пользователь";

    // 1) Получаем список userId получателей
    let userIds: string[] = [];

    if (groupIds.length > 0) {
      // По группам отправляем только ученикам или родителям
      if (recipient !== "students" && recipient !== "parents") {
        return c.json({ error: "Отправка по группам доступна только для учеников или родителей" }, 400);
      }

      // Проверяем доступ к выбранным группам
      const allowedGroups = await listNotificationGroupsForMember({
        memberId,
        organizationId,
        roleName: member.role?.name,
      });
      const allowedSet = new Set(allowedGroups.map((g) => g.id));
      const forbidden = groupIds.filter((id) => !allowedSet.has(id));
      if (forbidden.length > 0) {
        return c.json({ error: "Нет доступа к выбранным группам" }, 403);
      }

      if (recipient === "students") {
        const recipients = await db
          .select({ userId: organizationMembers.userId })
          .from(participantGroupMembers)
          .innerJoin(organizationMembers, eq(participantGroupMembers.memberId, organizationMembers.id))
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.isActive, true),
              inArray(participantGroupMembers.participantGroupId, groupIds),
              eq(roles.name, "Student")
            )
          );
        userIds = Array.from(new Set(recipients.map((r) => r.userId)));
      } else {
        // parents
        const studentRows = await db
          .select({ userId: organizationMembers.userId })
          .from(participantGroupMembers)
          .innerJoin(organizationMembers, eq(participantGroupMembers.memberId, organizationMembers.id))
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.isActive, true),
              inArray(participantGroupMembers.participantGroupId, groupIds),
              eq(roles.name, "Student")
            )
          );

        const childUserIds = Array.from(new Set(studentRows.map((r) => r.userId)));
        if (childUserIds.length === 0) {
          userIds = [];
        } else {
          const parentRows = await db
            .select({ userId: organizationMembers.userId })
            .from(userRelationships)
            .innerJoin(organizationMembers, eq(userRelationships.parentId, organizationMembers.userId))
            .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
            .where(
              and(
                eq(organizationMembers.organizationId, organizationId),
                eq(organizationMembers.isActive, true),
                eq(roles.name, "Parent"),
                inArray(userRelationships.childId, childUserIds)
              )
            );
          userIds = Array.from(new Set(parentRows.map((r) => r.userId)));
        }
      }
    } else {
      const roleNames = mapRecipientToRoleNames(recipient);

      const conditions = [
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.isActive, true),
      ];
      if (roleNames) conditions.push(inArray(roles.name, roleNames));

      const recipients = await db
        .select({ userId: organizationMembers.userId })
        .from(organizationMembers)
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(and(...conditions));

      userIds = Array.from(new Set(recipients.map((r) => r.userId)));
    }

    // 2) Создаём кампанию (история). В message храним исходный текст, без заголовка.
    const [campaign] = await db
      .insert(notificationCampaigns)
      .values({
        organizationId,
        createdByMemberId: memberId,
        type: "manual",
        recipientGroup: mapRecipientToDbEnum(recipient),
        // В UI история сейчас не показывает канал; оставляем "telegram" как дефолт, а deliveries создаём и для MAX тоже.
        channel: "telegram",
        message,
        metadata: { senderName, groupIds: groupIds.length > 0 ? groupIds : undefined },
      })
      .returning();

    // 3) Для каждого userId создаём delivery + ставим job, если есть привязка TG/MAX
    const telegramQueue = createTelegramQueue();
    const maxQueue = createMaxQueue();

    const telegramDeliveriesToQueue: Array<{ deliveryId: string; chatId: string; text: string }> = [];
    const maxDeliveriesToQueue: Array<{ deliveryId: string; chatId: string; text: string }> = [];
    const headerTime = formatRuDateTime(campaign.createdAt);
    const telegramText =
      `Новое уведомление от ${senderName}\n` +
      `${headerTime}\n\n` +
      `${message}`;

    for (const userId of userIds) {
      const [user] = await db
        .select({ profileData: users.profileData })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const telegramEnabled = user?.profileData?.notificationPreferences?.telegram ?? true;
      const maxEnabled = user?.profileData?.notificationPreferences?.max ?? true;

      // In-app: показываем всегда
      await db.insert(inAppNotifications).values({
        organizationId,
        userId,
        type: "manual",
        title: `Новое уведомление от ${senderName}`,
        message: telegramText,
        actionUrl: null,
        metadata: { campaignId: campaign.id, recipientGroup: recipient, groupIds: groupIds.length > 0 ? groupIds : undefined },
      });

      // ===== Telegram =====
      if (!telegramEnabled) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId,
          userId,
          channel: "telegram",
          status: "skipped",
          error: "telegram disabled by user preferences",
        });
      } else {
        // сначала пробуем привязку, созданную в рамках текущей организации, затем - глобальную
        const [linkOrg] = await db
          .select({ chatId: telegramLinks.chatId })
          .from(telegramLinks)
          .where(
            and(
              eq(telegramLinks.userId, userId),
              eq(telegramLinks.organizationId, organizationId),
              isNull(telegramLinks.revokedAt)
            )
          )
          .limit(1);

        const [linkGlobal] = linkOrg
          ? [null]
          : await db
              .select({ chatId: telegramLinks.chatId })
              .from(telegramLinks)
              .where(
                and(eq(telegramLinks.userId, userId), isNull(telegramLinks.organizationId), isNull(telegramLinks.revokedAt))
              )
              .limit(1);

        const link = linkOrg ?? linkGlobal;

        if (!link?.chatId) {
          await db.insert(notificationDeliveries).values({
            campaignId: campaign.id,
            organizationId,
            userId,
            channel: "telegram",
            status: "skipped",
            error: "telegram not linked",
          });
        } else {
          const [delivery] = await db
            .insert(notificationDeliveries)
            .values({
              campaignId: campaign.id,
              organizationId,
              userId,
              channel: "telegram",
              status: "queued",
            })
            .returning();

          telegramDeliveriesToQueue.push({ deliveryId: delivery.id, chatId: link.chatId, text: telegramText });
        }
      }

      // ===== MAX =====
      if (!maxEnabled) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId,
          userId,
          channel: "max",
          status: "skipped",
          error: "max disabled by user preferences",
        });
      } else {
        const [linkOrg] = await db
          .select({ chatId: maxLinks.chatId })
          .from(maxLinks)
          .where(and(eq(maxLinks.userId, userId), eq(maxLinks.organizationId, organizationId), isNull(maxLinks.revokedAt)))
          .limit(1);

        const [linkGlobal] = linkOrg
          ? [null]
          : await db
              .select({ chatId: maxLinks.chatId })
              .from(maxLinks)
              .where(and(eq(maxLinks.userId, userId), isNull(maxLinks.organizationId), isNull(maxLinks.revokedAt)))
              .limit(1);

        const link = linkOrg ?? linkGlobal;
        if (!link?.chatId) {
          await db.insert(notificationDeliveries).values({
            campaignId: campaign.id,
            organizationId,
            userId,
            channel: "max",
            status: "skipped",
            error: "max not linked",
          });
        } else {
          const [delivery] = await db
            .insert(notificationDeliveries)
            .values({
              campaignId: campaign.id,
              organizationId,
              userId,
              channel: "max",
              status: "queued",
            })
            .returning();

          maxDeliveriesToQueue.push({ deliveryId: delivery.id, chatId: link.chatId, text: telegramText });
        }
      }
    }

    // enqueue after DB writes (простая гарантия, без транзакций)
    await Promise.all(
      telegramDeliveriesToQueue.map((d) =>
        telegramQueue.add(
          "send",
          { deliveryId: d.deliveryId, chatId: d.chatId, text: d.text },
          {
            attempts: 5,
            backoff: { type: "exponential", delay: 2000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
            // BullMQ запрещает ':' в custom jobId
            jobId: `delivery-${d.deliveryId}`,
          }
        )
      )
    );

    await Promise.all(
      maxDeliveriesToQueue.map((d) =>
        maxQueue.add(
          "send",
          { deliveryId: d.deliveryId, chatId: d.chatId, text: d.text },
          {
            attempts: 5,
            backoff: { type: "exponential", delay: 2000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
            jobId: `delivery-${d.deliveryId}`,
          }
        )
      )
    );

    return c.json(
      {
        success: true,
        campaign: {
          id: campaign.id,
          message: campaign.message,
          recipient: recipient,
          createdAt: campaign.createdAt,
        },
        queued: telegramDeliveriesToQueue.length + maxDeliveriesToQueue.length,
      },
      200
    );
  } catch (error) {
    console.error("[Notifications] send - Ошибка:", error);
    return c.json({ error: "Не удалось отправить уведомление" }, 500);
  }
}

export async function getNotificationsHistoryHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.notifications?.view) {
      return c.json({ error: "Нет прав на просмотр уведомлений" }, 403);
    }

    const limit = Number(c.req.query("limit") ?? 20);
    const offset = Number(c.req.query("offset") ?? 0);

    const campaigns = await db
      .select({
        id: notificationCampaigns.id,
        message: notificationCampaigns.message,
        recipientGroup: notificationCampaigns.recipientGroup,
        createdAt: notificationCampaigns.createdAt,
      })
      .from(notificationCampaigns)
      // Показываем историю ТОЛЬКО отправителя (manual-рассылки из админки).
      .where(
        and(
          eq(notificationCampaigns.organizationId, organizationId),
          eq(notificationCampaigns.type, "manual"),
          eq(notificationCampaigns.createdByMemberId, memberId)
        )
      )
      .orderBy(desc(notificationCampaigns.createdAt))
      .limit(Math.min(limit, 200))
      .offset(Math.max(offset, 0));

    return c.json({ items: campaigns }, 200);
  } catch (error) {
    console.error("[Notifications] history - Ошибка:", error);
    return c.json({ error: "Не удалось получить историю уведомлений" }, 500);
  }
}

export async function getNotificationsSettingsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.notifications?.manage) {
      return c.json({ error: "Нет прав на управление уведомлениями" }, 403);
    }

    const [org] = await db
      .select({ settings: organizations.settings })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    const current = org?.settings?.notifications ?? {};

    return c.json(
      {
        settings: {
          classReminders: current.classReminders ?? true,
          classReminderHoursBefore: current.classReminderHoursBefore ?? 1,
          paymentNotifications: current.paymentNotifications ?? true,
          documentNotifications: current.documentNotifications ?? true,
          absenceReminders: current.absenceReminders ?? true,
          weeklyReports: current.weeklyReports ?? false,
        },
      },
      200
    );
  } catch (error) {
    console.error("[Notifications] settings get - Ошибка:", error);
    return c.json({ error: "Не удалось получить настройки уведомлений" }, 500);
  }
}

export async function updateNotificationsSettingsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.notifications?.manage) {
      return c.json({ error: "Нет прав на управление уведомлениями" }, 403);
    }

    const body = c.req.valid("json") as UpdateNotificationsSettingsDto;

    const [org] = await db
      .select({ settings: organizations.settings })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    const merged = {
      ...(org?.settings ?? { currency: "RUB" }),
      notifications: {
        ...(org?.settings?.notifications ?? {}),
        ...body,
      },
    };

    await db
      .update(organizations)
      .set({ settings: merged })
      .where(eq(organizations.id, organizationId));

    // If class reminder settings changed, reschedule upcoming reminders for the organization
    // (so the new "hours before" is applied to already created future events).
    if (body.classReminders !== undefined || body.classReminderHoursBefore !== undefined) {
      try {
        const classRemindersEnabled = merged.notifications?.classReminders ?? true;
        const hoursBefore = merged.notifications?.classReminderHoursBefore ?? 1;

        const upcoming = await db
          .select({ id: events.id, startTime: events.startTime, status: events.status })
          .from(events)
          .where(and(eq(events.organizationId, organizationId), gt(events.startTime, new Date()), ne(events.status, "canceled")))
          .limit(2000);

        for (const e of upcoming) {
          await unscheduleClassReminderForEvent(e.id);
          if (classRemindersEnabled) {
            await scheduleClassReminderForEvent({
              organizationId,
              eventId: e.id,
              startTime: new Date(e.startTime),
              hoursBefore,
            });
          }
        }
      } catch (e) {
        console.error("[Notifications] settings update - reschedule error:", e);
      }
    }

    return c.json({ success: true, settings: merged.notifications }, 200);
  } catch (error) {
    console.error("[Notifications] settings update - Ошибка:", error);
    return c.json({ error: "Не удалось обновить настройки уведомлений" }, 500);
  }
}


