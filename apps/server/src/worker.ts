import { Worker } from "bullmq";
import { initDatabase, getDb } from "./db/index.js";
import { Keyboard } from "@maxhub/max-bot-api";
import {
  activityAssignments,
  attendance,
  events,
  inAppNotifications,
  notificationCampaigns,
  notificationDeliveries,
  organizations,
  organizationMembers,
  participantGroupMembers,
  payments,
  roles,
  telegramLinks,
  maxLinks,
  userRelationships,
  users,
} from "@shared/schema";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { createTelegramQueue, createMaxQueue, getRedisConnection, type MaxSendJob, type NotificationsJob, type TelegramSendJob } from "./lib/queues.js";
import { telegramSendMessage } from "./lib/telegram-api.js";
import { maxSendMessage } from "./lib/max-api.js";
import { formatRuDateTime } from "./lib/datetime.js";

function formatRuHours(n: number) {
  const nn = Math.abs(Math.trunc(n));
  const mod10 = nn % 10;
  const mod100 = nn % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "час"
      : mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)
        ? "часа"
        : "часов";
  return `${nn} ${word}`;
}

/**
 * Worker process:
 * - читает очередь telegram
 * - отправляет сообщения в Telegram
 * - обновляет notification_deliveries
 */
async function main() {
  console.log("🔄 [Worker] init DB...");
  initDatabase();
  const db = getDb();

  console.log("🔄 [Worker] starting BullMQ worker (queue: telegram)...");
  const connection = getRedisConnection();

  const worker = new Worker<TelegramSendJob>(
    "telegram",
    async (job) => {
      const { deliveryId, chatId, text } = job.data;

      try {
        await telegramSendMessage({ chatId, text, replyMarkup: job.data.replyMarkup });

        await db
          .update(notificationDeliveries)
          .set({
            status: "sent",
            error: null,
            sentAt: new Date(),
          })
          .where(eq(notificationDeliveries.id, deliveryId));

        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        await db
          .update(notificationDeliveries)
          .set({
            status: "failed",
            error: message,
            attempts: sql`${notificationDeliveries.attempts} + 1`,
          })
          .where(eq(notificationDeliveries.id, deliveryId));

        throw err;
      }
    },
    {
      connection,
      // Telegram лимиты зависят от бота/типа чатов; это безопасный дефолт
      limiter: { max: 25, duration: 1000 },
    }
  );

  worker.on("failed", (job, err) => {
    console.error("❌ [Worker] job failed", job?.id, err);
  });

  worker.on("completed", (job) => {
    console.log("✅ [Worker] job completed", job.id);
  });

  // ============================
  // MAX sends
  // ============================
  console.log("🔄 [Worker] starting BullMQ worker (queue: max)...");

  const maxWorker = new Worker<MaxSendJob>(
    "max",
    async (job) => {
      const { deliveryId, chatId, text, attachments } = job.data;

      try {
        await maxSendMessage({ chatId, text, attachments });

        await db
          .update(notificationDeliveries)
          .set({
            status: "sent",
            error: null,
            sentAt: new Date(),
          })
          .where(eq(notificationDeliveries.id, deliveryId));

        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        await db
          .update(notificationDeliveries)
          .set({
            status: "failed",
            error: message,
            attempts: sql`${notificationDeliveries.attempts} + 1`,
          })
          .where(eq(notificationDeliveries.id, deliveryId));

        throw err;
      }
    },
    {
      connection,
      // консервативный лимит до уточнения rate limits MAX
      limiter: { max: 25, duration: 1000 },
    }
  );

  maxWorker.on("failed", (job, err) => {
    console.error("❌ [Worker] max job failed", job?.id, err);
  });

  maxWorker.on("completed", (job) => {
    console.log("✅ [Worker] max job completed", job.id);
  });

  console.log("✅ [Worker] ready");

  // ============================
  // High-level notifications
  // ============================
  console.log("🔄 [Worker] starting BullMQ worker (queue: notifications)...");

  const notificationsWorker = new Worker<NotificationsJob>(
    "notifications",
    async (job) => {
      if (job.data.type === "payment_received") {
        const { organizationId, paymentId } = job.data;

        // org-level switch
        const [org] = await db
          .select({ settings: organizations.settings })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
          .limit(1);
        const orgEnabled = org?.settings?.notifications?.paymentNotifications ?? true;
        if (!orgEnabled) return { ok: true, skipped: "org_disabled" };

        const [p] = await db
          .select({
            id: payments.id,
            amountFinal: payments.amountFinal,
            status: payments.status,
            createdAt: payments.createdAt,
            userPayerId: payments.userPayerId,
            memberRecipientId: payments.memberRecipientId,
          })
          .from(payments)
          .where(and(eq(payments.id, paymentId), eq(payments.organizationId, organizationId)))
          .limit(1);

        if (!p) return { ok: true, skipped: "payment_not_found" };

        // recipients: payer + recipient + admins/owner
        const recipientUserIds = new Set<string>();
        if (p.userPayerId) recipientUserIds.add(p.userPayerId);

        if (p.memberRecipientId) {
          const [rec] = await db
            .select({ userId: organizationMembers.userId })
            .from(organizationMembers)
            .where(eq(organizationMembers.id, p.memberRecipientId))
            .limit(1);
          if (rec?.userId) recipientUserIds.add(rec.userId);
        }

        const adminRows = await db
          .select({ userId: organizationMembers.userId })
          .from(organizationMembers)
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.isActive, true),
              inArray(roles.name, ["Admin", "Owner"])
            )
          );
        adminRows.forEach((a) => recipientUserIds.add(a.userId));

        const text =
          `💳 Платёж получен\n` +
          `Сумма: ${p.amountFinal}\n` +
          `Статус: ${p.status}\n` +
          `Время: ${formatRuDateTime(p.createdAt)}`;

        const [campaign] = await db
          .insert(notificationCampaigns)
          .values({
            organizationId,
            createdByMemberId: null,
            type: "system",
            recipientGroup: "custom",
            channel: "telegram",
            message: text,
            metadata: { paymentId, kind: "payment_received" },
          })
          .returning();

        const telegramQueue = createTelegramQueue();
        const maxQueue = createMaxQueue();
        const telegramJobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];
        const maxJobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];

        for (const userId of recipientUserIds) {
          const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);
          const telegramEnabled = u?.profileData?.notificationPreferences?.telegram ?? true;
          const maxEnabled = u?.profileData?.notificationPreferences?.max ?? true;
          const siteEnabled = u?.profileData?.notificationPreferences?.push ?? true;
          const paymentEnabled = (u?.profileData as any)?.notificationPreferences?.paymentNotifications ?? true;

          if (siteEnabled) {
            await db.insert(inAppNotifications).values({
              organizationId,
              userId,
              type: "payment_received",
              title: "Платёж получен",
              message: text,
              actionUrl: "/payments",
              metadata: { paymentId },
            });
          }

          // ===== Telegram =====
          if (!telegramEnabled || !paymentEnabled) {
            await db.insert(notificationDeliveries).values({
              campaignId: campaign.id,
              organizationId,
              userId,
              channel: "telegram",
              status: "skipped",
              error: !telegramEnabled ? "telegram disabled by user preferences" : "payment notifications disabled by user preferences",
            });
          } else {
            const [linkOrg] = await db
              .select({ chatId: telegramLinks.chatId })
              .from(telegramLinks)
              .where(and(eq(telegramLinks.userId, userId), eq(telegramLinks.organizationId, organizationId), isNull(telegramLinks.revokedAt)))
              .limit(1);

            const [linkGlobal] = linkOrg
              ? [null]
              : await db
                  .select({ chatId: telegramLinks.chatId })
                  .from(telegramLinks)
                  .where(and(eq(telegramLinks.userId, userId), isNull(telegramLinks.organizationId), isNull(telegramLinks.revokedAt)))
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

              telegramJobs.push({ deliveryId: delivery.id, chatId: link.chatId, text });
            }
          }

          // ===== MAX =====
          if (!maxEnabled || !paymentEnabled) {
            await db.insert(notificationDeliveries).values({
              campaignId: campaign.id,
              organizationId,
              userId,
              channel: "max",
              status: "skipped",
              error: !maxEnabled ? "max disabled by user preferences" : "payment notifications disabled by user preferences",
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

              maxJobs.push({ deliveryId: delivery.id, chatId: link.chatId, text });
            }
          }
        }

        await Promise.all(
          telegramJobs.map((j) =>
            telegramQueue.add(
              "send",
              { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
              { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
            )
          )
        );

        await Promise.all(
          maxJobs.map((j) =>
            maxQueue.add(
              "send",
              { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
              { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
            )
          )
        );

        return { ok: true, queued: telegramJobs.length + maxJobs.length };
      }

      if (job.data.type === "document_uploaded") {
        // Пока в схеме БД нет сущности "document", поэтому этот тип уведомлений зарезервирован.
        return { ok: true, skipped: "not_implemented" };
      }

      if (job.data.type === "absence_marked") {
        const { organizationId, attendanceId } = job.data;

        const [row] = await db
          .select({
            attendanceId: attendance.id,
            eventId: events.id,
            eventTitle: events.title,
            eventStart: events.startTime,
            activityId: events.activityId,
            studentMemberId: attendance.studentId,
            studentUserId: organizationMembers.userId,
            studentName: users.fullName,
            eventStaff: events.eventStaff,
          })
          .from(attendance)
          .innerJoin(events, eq(attendance.eventId, events.id))
          .innerJoin(organizationMembers, eq(attendance.studentId, organizationMembers.id))
          .innerJoin(users, eq(organizationMembers.userId, users.id))
          .where(and(eq(attendance.id, attendanceId), eq(events.organizationId, organizationId)))
          .limit(1);

        if (!row) return { ok: true, skipped: "attendance_not_found" };

        // org-level switch
        const [org] = await db
          .select({ settings: organizations.settings })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
          .limit(1);
        const orgEnabled = org?.settings?.notifications?.absenceReminders ?? true;
        if (!orgEnabled) return { ok: true, skipped: "org_disabled" };

        // recipients: student + parents + trainers + admins/owner
        const recipientUserIds = new Set<string>();
        recipientUserIds.add(row.studentUserId);

        const parentRows = await db
          .select({ parentId: userRelationships.parentId })
          .from(userRelationships)
          .where(eq(userRelationships.childId, row.studentUserId));
        if (parentRows.length > 0) {
          const parentIds = Array.from(new Set(parentRows.map((p) => p.parentId)));
          const parentPrefs = await db
            .select({ userId: users.id, profileData: users.profileData })
            .from(users)
            .where(inArray(users.id, parentIds));

          const allowedParents = new Set<string>();
          parentPrefs.forEach((p) => {
            const map = (p.profileData as any)?.notificationPreferences?.childNotifications as Record<string, boolean> | undefined;
            if (map?.[row.studentUserId] === false) return;
            allowedParents.add(p.userId);
          });

          // если у какого-то родителя нет профиля (редко) — считаем, что подписка включена
          parentIds.forEach((pid) => {
            if (!parentPrefs.some((p) => p.userId === pid)) allowedParents.add(pid);
          });

          allowedParents.forEach((pid) => recipientUserIds.add(pid));
        }

        const adminRows = await db
          .select({ userId: organizationMembers.userId })
          .from(organizationMembers)
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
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
                eq(organizationMembers.organizationId, organizationId),
                eq(organizationMembers.isActive, true),
                inArray(organizationMembers.id, Array.from(trainerMemberIds)),
                eq(roles.name, "Trainer")
              )
            );
          trainers.forEach((t) => recipientUserIds.add(t.userId));
        }

        const text =
          `❗ Пропуск занятия\n` +
          `Ученик: ${row.studentName}\n` +
          `Занятие: ${row.eventTitle}\n` +
          `Время: ${formatRuDateTime(row.eventStart)}`;

        const [campaign] = await db
          .insert(notificationCampaigns)
          .values({
            organizationId,
            createdByMemberId: null,
            type: "system",
            recipientGroup: "custom",
            channel: "telegram",
            message: text,
            metadata: { attendanceId, eventId: row.eventId, kind: "absence_marked" },
          })
          .returning();

        const telegramQueue = createTelegramQueue();
        const maxQueue = createMaxQueue();
        const telegramJobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];
        const maxJobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];

        for (const userId of recipientUserIds) {
          const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);
          const telegramEnabled = u?.profileData?.notificationPreferences?.telegram ?? true;
          const maxEnabled = u?.profileData?.notificationPreferences?.max ?? true;
          const siteEnabled = u?.profileData?.notificationPreferences?.push ?? true;
          const absenceEnabled = (u?.profileData as any)?.notificationPreferences?.absenceReminders ?? true;

          if (siteEnabled) {
            await db.insert(inAppNotifications).values({
              organizationId,
              userId,
              type: "absence_marked",
              title: "Пропуск занятия",
              message: text,
              actionUrl: `/classes/${row.eventId}`,
              metadata: { attendanceId, eventId: row.eventId },
            });
          }

          // ===== Telegram =====
          if (!telegramEnabled || !absenceEnabled) {
            await db.insert(notificationDeliveries).values({
              campaignId: campaign.id,
              organizationId,
              userId,
              channel: "telegram",
              status: "skipped",
              error: !telegramEnabled ? "telegram disabled by user preferences" : "absence reminders disabled by user preferences",
            });
          } else {
            const [linkOrg] = await db
              .select({ chatId: telegramLinks.chatId })
              .from(telegramLinks)
              .where(and(eq(telegramLinks.userId, userId), eq(telegramLinks.organizationId, organizationId), isNull(telegramLinks.revokedAt)))
              .limit(1);

            const [linkGlobal] = linkOrg
              ? [null]
              : await db
                  .select({ chatId: telegramLinks.chatId })
                  .from(telegramLinks)
                  .where(and(eq(telegramLinks.userId, userId), isNull(telegramLinks.organizationId), isNull(telegramLinks.revokedAt)))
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

              telegramJobs.push({ deliveryId: delivery.id, chatId: link.chatId, text });
            }
          }

          // ===== MAX =====
          if (!maxEnabled || !absenceEnabled) {
            await db.insert(notificationDeliveries).values({
              campaignId: campaign.id,
              organizationId,
              userId,
              channel: "max",
              status: "skipped",
              error: !maxEnabled ? "max disabled by user preferences" : "absence reminders disabled by user preferences",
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

              maxJobs.push({ deliveryId: delivery.id, chatId: link.chatId, text });
            }
          }
        }

        await Promise.all(
          telegramJobs.map((j) =>
            telegramQueue.add(
              "send",
              { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
              { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
            )
          )
        );

        await Promise.all(
          maxJobs.map((j) =>
            maxQueue.add(
              "send",
              { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
              { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
            )
          )
        );

        return { ok: true, queued: telegramJobs.length + maxJobs.length };
      }

      if (!(job.data.type === "class_reminder" || job.data.type === "class_reminder_60m")) return { ok: true };

      const hoursBefore = job.data.type === "class_reminder" ? job.data.hoursBefore : 1;

      const { organizationId, eventId } = job.data;

      // 1) Проверяем, что событие существует и не отменено
      const [event] = await db
        .select({
          id: events.id,
          title: events.title,
          startTime: events.startTime,
          activityId: events.activityId,
          status: events.status,
          eventStaff: events.eventStaff,
        })
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.organizationId, organizationId)))
        .limit(1);

      if (!event) return { ok: true, skipped: "event_not_found" };
      if (event.status === "canceled") return { ok: true, skipped: "event_canceled" };

      // 2) Проверяем глобальный флаг организации
      const [org] = await db
        .select({ settings: organizations.settings })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .limit(1);

      const orgEnabled = org?.settings?.notifications?.classReminders ?? true;
      if (!orgEnabled) return { ok: true, skipped: "org_disabled" };

      // 3) Собираем получателей: ученики+их родители+тренеры
      // 3.1 Ученики (через activity -> cohorts + existing attendance)
      const studentMemberIds = new Set<string>();

      if (event.activityId) {
        const cohortAssignments = await db
          .select({ participantGroupId: activityAssignments.participantGroupId })
          .from(activityAssignments)
          .where(and(eq(activityAssignments.activityId, event.activityId), isNotNull(activityAssignments.participantGroupId)));

        const cohortIds = cohortAssignments
          .map((a) => a.participantGroupId)
          .filter((id): id is string => id !== null);

        if (cohortIds.length > 0) {
          const cohortMembers = await db
            .select({ memberId: participantGroupMembers.memberId })
            .from(participantGroupMembers)
            .where(inArray(participantGroupMembers.participantGroupId, cohortIds));
          cohortMembers.forEach((m) => studentMemberIds.add(m.memberId));
        }
      }

      const existingAttendance = await db
        .select({ studentId: attendance.studentId })
        .from(attendance)
        .where(eq(attendance.eventId, eventId));
      existingAttendance.forEach((a) => studentMemberIds.add(a.studentId));

      // memberId -> userId для учеников
      const studentUsers = studentMemberIds.size
        ? await db
            .select({ userId: organizationMembers.userId })
            .from(organizationMembers)
            .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
            .where(
              and(
                eq(organizationMembers.organizationId, organizationId),
                eq(organizationMembers.isActive, true),
                inArray(organizationMembers.id, Array.from(studentMemberIds)),
                eq(roles.name, "Student")
              )
            )
        : [];
      const studentUserIds = studentUsers.map((s) => s.userId);

      // attendanceId для каждого studentUserId (нужен для inline-кнопок)
      const studentAttendanceRows = await db
        .select({
          attendanceId: attendance.id,
          studentUserId: organizationMembers.userId,
        })
        .from(attendance)
        .innerJoin(organizationMembers, eq(attendance.studentId, organizationMembers.id))
        .where(and(eq(attendance.eventId, eventId), eq(organizationMembers.organizationId, organizationId)));

      const studentAttendanceMap = new Map(studentAttendanceRows.map((r) => [r.studentUserId, r.attendanceId]));

      // Родители учеников (с учетом подписки parent->child)
      const parentPairs = studentUserIds.length
        ? await db
            .select({ parentId: userRelationships.parentId, childId: userRelationships.childId })
            .from(userRelationships)
            .where(inArray(userRelationships.childId, studentUserIds))
        : [];

      const parentToChildren = new Map<string, Set<string>>();
      parentPairs.forEach((p) => {
        if (!parentToChildren.has(p.parentId)) parentToChildren.set(p.parentId, new Set());
        parentToChildren.get(p.parentId)!.add(p.childId);
      });

      const parentIds = Array.from(parentToChildren.keys());
      let parentUserIds: string[] = [];
      if (parentIds.length > 0) {
        const parentPrefs = await db
          .select({ userId: users.id, profileData: users.profileData })
          .from(users)
          .where(inArray(users.id, parentIds));

        const allowed = new Set<string>();
        parentPrefs.forEach((p) => {
          const map = (p.profileData as any)?.notificationPreferences?.childNotifications as Record<string, boolean> | undefined;
          const children = parentToChildren.get(p.userId);
          if (!children || children.size === 0) return;
          for (const childId of children) {
            if (map?.[childId] !== false) {
              allowed.add(p.userId);
              break;
            }
          }
        });

        // родители без profileData/строк в users: включаем по умолчанию
        parentIds.forEach((pid) => {
          if (!parentPrefs.some((p) => p.userId === pid)) allowed.add(pid);
        });

        parentUserIds = Array.from(allowed);
      }

      // Тренеры (eventStaff.memberId -> Trainer userId; fallback activityAssignments.memberId)
      const trainerMemberIds = new Set<string>();
      const staff = (event.eventStaff ?? []) as Array<{ memberId?: string | null }>;
      staff.forEach((s) => {
        if (s?.memberId) trainerMemberIds.add(s.memberId);
      });

      if (trainerMemberIds.size === 0 && event.activityId) {
        const assigned = await db
          .select({ memberId: activityAssignments.memberId })
          .from(activityAssignments)
          .where(and(eq(activityAssignments.activityId, event.activityId), isNotNull(activityAssignments.memberId)));
        assigned.forEach((x) => {
          if (x.memberId) trainerMemberIds.add(x.memberId);
        });
      }

      const trainerUserIds = trainerMemberIds.size
        ? (
            await db
              .select({ userId: organizationMembers.userId })
              .from(organizationMembers)
              .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
              .where(
                and(
                  eq(organizationMembers.organizationId, organizationId),
                  eq(organizationMembers.isActive, true),
                  inArray(organizationMembers.id, Array.from(trainerMemberIds)),
                  eq(roles.name, "Trainer")
                )
              )
          ).map((t) => t.userId)
        : [];

      const recipientUserIds = Array.from(new Set([...studentUserIds, ...parentUserIds, ...trainerUserIds]));
      if (recipientUserIds.length === 0) return { ok: true, skipped: "no_recipients" };

      const text =
        `⏰ Напоминание о занятии через ${formatRuHours(hoursBefore)}\n` +
        `Занятие: ${event.title}\n` +
        `Начало: ${formatRuDateTime(event.startTime)}`;

      // 4) Создаём campaign (system) + deliveries + jobs telegram
      const [campaign] = await db
        .insert(notificationCampaigns)
        .values({
          organizationId,
          createdByMemberId: null,
          type: "system",
          recipientGroup: "custom",
          channel: "telegram",
          message: text,
          metadata: { eventId, kind: "class_reminder_60m" },
        })
        .returning();

      const telegramJobs: Array<{ deliveryId: string; chatId: string; text: string; replyMarkup?: unknown }> = [];
      const maxJobs: Array<{ deliveryId: string; chatId: string; text: string; attachments?: unknown }> = [];

      for (const userId of recipientUserIds) {
        const [u] = await db.select({ profileData: users.profileData }).from(users).where(eq(users.id, userId)).limit(1);
        const telegramEnabled = u?.profileData?.notificationPreferences?.telegram ?? true;
        const maxEnabled = u?.profileData?.notificationPreferences?.max ?? true;
        const siteEnabled = u?.profileData?.notificationPreferences?.push ?? true;
        const remindersEnabled = (u?.profileData as any)?.notificationPreferences?.classReminders ?? true;

        if (siteEnabled) {
          await db.insert(inAppNotifications).values({
            organizationId,
            userId,
            type: "class_reminder_60m",
            title: "Напоминание о занятии",
            message: text,
            actionUrl: `/classes/${eventId}`,
            metadata: { eventId },
          });
        }

        // Inline-кнопки добавляем только ученику (у родителей может быть несколько детей -> будет неоднозначно)
        const attendanceIdForButtons = studentAttendanceMap.get(userId);
        const replyMarkup =
          studentUserIds.includes(userId) && attendanceIdForButtons
            ? {
                inline_keyboard: [
                  [
                    { text: "🤒 Пропущу по болезни", callback_data: `att:${attendanceIdForButtons}:illness` },
                    { text: "⏳ Опаздываю", callback_data: `att:${attendanceIdForButtons}:late` },
                  ],
                  [{ text: "✅ Приду по расписанию", callback_data: `att:${attendanceIdForButtons}:ok` }],
                ],
              }
            : undefined;

        const maxAttachments =
          studentUserIds.includes(userId) && attendanceIdForButtons
            ? [
                Keyboard.inlineKeyboard([
                  [
                    Keyboard.button.callback("🤒 Пропущу по болезни", `att:${attendanceIdForButtons}:illness`, { intent: "negative" }),
                    Keyboard.button.callback("⏳ Опаздываю", `att:${attendanceIdForButtons}:late`, { intent: "default" }),
                  ],
                  [Keyboard.button.callback("✅ Приду по расписанию", `att:${attendanceIdForButtons}:ok`, { intent: "positive" })],
                ]),
              ]
            : undefined;

        // ===== Telegram =====
        if (!telegramEnabled || !remindersEnabled) {
          await db.insert(notificationDeliveries).values({
            campaignId: campaign.id,
            organizationId,
            userId,
            channel: "telegram",
            status: "skipped",
            error: !telegramEnabled ? "telegram disabled by user preferences" : "class reminders disabled by user preferences",
          });
        } else {
          // org-specific first, then global
          const [linkOrg] = await db
            .select({ chatId: telegramLinks.chatId })
            .from(telegramLinks)
            .where(and(eq(telegramLinks.userId, userId), eq(telegramLinks.organizationId, organizationId), isNull(telegramLinks.revokedAt)))
            .limit(1);

          const [linkGlobal] = linkOrg
            ? [null]
            : await db
                .select({ chatId: telegramLinks.chatId })
                .from(telegramLinks)
                .where(and(eq(telegramLinks.userId, userId), isNull(telegramLinks.organizationId), isNull(telegramLinks.revokedAt)))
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

            telegramJobs.push({ deliveryId: delivery.id, chatId: link.chatId, text, replyMarkup });
          }
        }

        // ===== MAX =====
        if (!maxEnabled || !remindersEnabled) {
          await db.insert(notificationDeliveries).values({
            campaignId: campaign.id,
            organizationId,
            userId,
            channel: "max",
            status: "skipped",
            error: !maxEnabled ? "max disabled by user preferences" : "class reminders disabled by user preferences",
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

            maxJobs.push({ deliveryId: delivery.id, chatId: link.chatId, text, attachments: maxAttachments });
          }
        }
      }

      // enqueue telegram sends
      const telegramQueue = createTelegramQueue();
      await Promise.all(
        telegramJobs.map((j) =>
          telegramQueue.add(
            "send",
            { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text, replyMarkup: j.replyMarkup },
            { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
          )
        )
      );

      // enqueue max sends
      const maxQueue = createMaxQueue();
      await Promise.all(
        maxJobs.map((j) =>
          maxQueue.add(
            "send",
            { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text, attachments: j.attachments },
            { attempts: 5, backoff: { type: "exponential", delay: 2000 }, jobId: `delivery-${j.deliveryId}` }
          )
        )
      );

      return { ok: true, queued: telegramJobs.length + maxJobs.length };
    },
    { connection }
  );

  notificationsWorker.on("failed", (job, err) => {
    console.error("❌ [Worker] notifications job failed", job?.id, err);
  });

  notificationsWorker.on("completed", (job) => {
    console.log("✅ [Worker] notifications job completed", job.id);
  });
}

main().catch((e) => {
  console.error("❌ [Worker] fatal error:", e);
  process.exit(1);
});


