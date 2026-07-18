import type { Context } from "hono";
import { ZodError } from "zod";
import { getDb } from "../../db/index.js";
import {
  attendance,
  events,
  organizationMembers,
  users,
  userRelationships,
  activities,
  activityAssignments,
  participantGroups,
  participantGroupMembers,
  roles,
  locations,
  telegramLinks,
  notificationCampaigns,
  notificationDeliveries,
} from "@shared/schema";
import { eq, and, inArray, isNotNull, gte, lte, or, desc, sql, isNull } from "drizzle-orm";
import { bulkAttendanceDto, updateAttendanceDto, attendanceHistoryQuerySchema, attendanceReportDto } from "./dto.js";
import { canAccessEvent, getMemberWithPermissions } from "../../lib/access-control.js";
import { applyEventScopeFilter } from "../../lib/scope-filtering.js";
import { createNotificationsQueue, createTelegramQueue } from "../../lib/queues.js";
import { formatRuDateTime } from "../../lib/datetime.js";

const db = getDb();

/**
 * Получить список студентов, записанных на событие
 * 
 * ВАЖНО: attendance является единственным источником истины для списка студентов на конкретное событие.
 * Activity/cohort используются только в event-generator.ts для автоматического создания записей в attendance
 * при генерации событий из серии.
 * 
 * Это позволяет:
 * - Легко удалять студентов (запись всегда существует)
 * - Делать замены (изменить studentId в attendance)
 * - Редактировать список предсказуемо (работаем только с attendance)
 * - Сохранять историю изменений (все изменения в attendance)
 */
async function getEventStudents(eventId: string, organizationId: string): Promise<Array<{
  memberId: string;
  userId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
}>> {
  // Получаем студентов из attendance (единственный источник истины)
  const existingAttendance = await db
    .select({ studentId: attendance.studentId })
    .from(attendance)
    .where(eq(attendance.eventId, eventId));

  if (existingAttendance.length === 0) {
    return [];
  }

  const studentIds = existingAttendance.map(a => a.studentId);

  // Получаем полную информацию о студентах (только с ролью "Student")
  // ВАЖНО: не фильтруем по isActive, так как студенты из attendance должны отображаться
  // независимо от их текущего статуса активности (исторические записи)
  const students = await db
    .select({
      memberId: organizationMembers.id,
      userId: organizationMembers.userId,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      avatarUrl: users.avatarUrl,
    })
    .from(organizationMembers)
    .innerJoin(users, eq(organizationMembers.userId, users.id))
    .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
    .where(
      and(
        inArray(organizationMembers.id, studentIds),
        eq(organizationMembers.organizationId, organizationId),
        eq(roles.name, "Student") // Фильтруем только студентов
      )
    );

  return students;
}

/**
 * GET /api/events/:id/attendance
 * Получить посещаемость события
 */
export async function getEventAttendanceHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const eventId = c.req.param("id");

    if (!memberId || !organizationId || !eventId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверяем доступ к событию
    const hasAccess = await canAccessEvent(memberId, eventId, "attendance.view");
    if (!hasAccess) {
      return c.json({ error: "Нет доступа к этому событию" }, 403);
    }

    // Получаем событие
    const event = await db
      .select()
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.organizationId, organizationId)))
      .limit(1);

    if (event.length === 0) {
      return c.json({ error: "Событие не найдено" }, 404);
    }

    const eventData = event[0];

    // Получаем список студентов для события (только из attendance)
    const students = await getEventStudents(eventId, organizationId);

    // Получаем существующие записи посещаемости
    const attendanceRecords = await db
      .select({
        id: attendance.id,
        studentId: attendance.studentId,
        status: attendance.status,
        paymentId: attendance.paymentId,
        updatedAt: attendance.updatedAt,
      })
      .from(attendance)
      .where(eq(attendance.eventId, eventId));

    // Создаем мапу для быстрого поиска
    const attendanceMap = new Map(
      attendanceRecords.map(a => [a.studentId, a])
    );

    // Формируем ответ: все записи реальные (из attendance)
    // getEventStudents уже возвращает только студентов из attendance
    const records = students.map(student => {
      const existing = attendanceMap.get(student.memberId);
      // Запись всегда должна существовать, так как getEventStudents получает студентов только из attendance
      if (!existing) {
        console.warn(`[Attendance] Student ${student.memberId} found in getEventStudents but not in attendance records for event ${eventId}`);
        // Возвращаем запись с null id (не должно происходить, но для безопасности)
        return {
          id: null,
          studentId: student.memberId,
          student: {
            id: student.memberId,
            fullName: student.fullName,
            email: student.email,
            phone: student.phone,
            avatarUrl: student.avatarUrl,
          },
          status: "booked" as const,
          paymentId: null,
          updatedAt: null,
        };
      }
      return {
        id: existing.id,
        studentId: student.memberId,
        student: {
          id: student.memberId,
          fullName: student.fullName,
          email: student.email,
          phone: student.phone,
          avatarUrl: student.avatarUrl,
        },
        status: existing.status,
        paymentId: existing.paymentId,
        updatedAt: existing.updatedAt,
      };
    });

    // Получаем название локации
    let locationName: string | null = null;
    if (eventData.locationId) {
      const [location] = await db
        .select({ name: locations.name })
        .from(locations)
        .where(eq(locations.id, eventData.locationId))
        .limit(1);
      locationName = location?.name || null;
    }

    return c.json({
      event: {
        id: eventData.id,
        title: eventData.title,
        startTime: eventData.startTime,
        endTime: eventData.endTime,
        locationId: eventData.locationId,
        locationName, // Добавляем название локации
        activityId: eventData.activityId,
        notes: eventData.notes,
      },
      records,
    });
  } catch (error) {
    console.error("[Attendance] GET /api/events/:id/attendance - Ошибка:", error);
    return c.json({ error: "Не удалось получить посещаемость" }, 500);
  }
}

/**
 * POST /api/events/:id/attendance
 * Массовое сохранение/обновление посещаемости
 */
export async function saveEventAttendanceHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const eventId = c.req.param("id");

    if (!memberId || !organizationId || !eventId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверяем права на отметку посещаемости
    const member = await getMemberWithPermissions(memberId);
    if (!member) {
      return c.json({ error: "Участник не найден" }, 404);
    }

    const permissions = member.effectivePermissions;
    if (!permissions?.attendance?.mark) {
      return c.json({ error: "Нет прав на отметку посещаемости" }, 403);
    }

    // Проверяем доступ к событию
    const hasAccess = await canAccessEvent(memberId, eventId, "attendance.mark");
    if (!hasAccess) {
      return c.json({ error: "Нет доступа к этому событию" }, 403);
    }

    // Валидация входных данных
    const body = await c.req.json();
    const validated = bulkAttendanceDto.parse(body);

    // Проверяем существование события
    const event = await db
      .select()
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.organizationId, organizationId)))
      .limit(1);

    if (event.length === 0) {
      return c.json({ error: "Событие не найдено" }, 404);
    }

    // Обновляем примечания к событию, если они указаны
    if (validated.notes !== undefined) {
      await db
        .update(events)
        .set({ notes: validated.notes })
        .where(eq(events.id, eventId));
    }

    // Получаем существующие записи посещаемости
    const existingRecords = await db
      .select()
      .from(attendance)
      .where(eq(attendance.eventId, eventId));

    const existingMap = new Map(existingRecords.map(r => [r.studentId, r]));

    // Обрабатываем каждую запись
    const results = await Promise.all(
      validated.records.map(async (record) => {
        const existing = existingMap.get(record.studentId);

        if (existing) {
          // Обновляем существующую запись
          const [updated] = await db
            .update(attendance)
            .set({
              status: record.status,
              updatedAt: new Date(),
            })
            .where(eq(attendance.id, existing.id))
            .returning();

          // Авто-уведомление: отсутствие (если статус стал absent)
          if (existing.status !== "absent" && record.status === "absent") {
            const q = createNotificationsQueue();
            await q.add(
              "absence_marked",
              { type: "absence_marked", organizationId, attendanceId: existing.id },
              {
                attempts: 3,
                backoff: { type: "exponential", delay: 2000 },
                jobId: `absence-${existing.id}`,
                removeOnComplete: 1000,
                removeOnFail: 5000,
              }
            );
          }

          return updated;
        } else {
          // Создаем новую запись
          const [created] = await db
            .insert(attendance)
            .values({
              eventId,
              studentId: record.studentId,
              status: record.status,
            })
            .returning();

          // Авто-уведомление: отсутствие (если сразу создано absent)
          if (record.status === "absent") {
            const q = createNotificationsQueue();
            await q.add(
              "absence_marked",
              { type: "absence_marked", organizationId, attendanceId: created.id },
              {
                attempts: 3,
                backoff: { type: "exponential", delay: 2000 },
                jobId: `absence-${created.id}`,
                removeOnComplete: 1000,
                removeOnFail: 5000,
              }
            );
          }

          return created;
        }
      })
    );

    return c.json({
      success: true,
      message: "Посещаемость сохранена",
      records: results,
    }, 200);
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Attendance] Ошибка валидации:", error.errors);
      return c.json({ error: "Ошибка валидации данных", details: error.errors }, 400);
    }
    console.error("[Attendance] POST /api/events/:id/attendance - Ошибка:", error);
    return c.json({ error: "Не удалось сохранить посещаемость" }, 500);
  }
}

/**
 * PATCH /api/attendance/:id
 * Обновить статус одной записи посещаемости
 */
export async function updateAttendanceHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const attendanceId = c.req.param("id");

    if (!memberId || !organizationId || !attendanceId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверяем права
    const member = await getMemberWithPermissions(memberId);
    if (!member) {
      return c.json({ error: "Участник не найден" }, 404);
    }

    const permissions = member.effectivePermissions;
    if (!permissions?.attendance?.mark) {
      return c.json({ error: "Нет прав на отметку посещаемости" }, 403);
    }

    // Валидация входных данных
    const body = await c.req.json();
    const validated = updateAttendanceDto.parse(body);

    // Получаем запись посещаемости с проверкой доступа к событию
    const attendanceRecord = await db
      .select({
        attendance: attendance,
        event: events,
      })
      .from(attendance)
      .innerJoin(events, eq(attendance.eventId, events.id))
      .where(
        and(
          eq(attendance.id, attendanceId),
          eq(events.organizationId, organizationId)
        )
      )
      .limit(1);

    if (attendanceRecord.length === 0) {
      return c.json({ error: "Запись посещаемости не найдена" }, 404);
    }

    // Проверяем доступ к событию
    const hasAccess = await canAccessEvent(
      memberId,
      attendanceRecord[0].event.id,
      "attendance.mark"
    );
    if (!hasAccess) {
      return c.json({ error: "Нет доступа к этому событию" }, 403);
    }

    const beforeStatus = attendanceRecord[0].attendance.status;

    // Обновляем запись
    const [updated] = await db
      .update(attendance)
      .set({
        status: validated.status,
        paymentId: validated.paymentId || undefined,
        updatedAt: new Date(),
      })
      .where(eq(attendance.id, attendanceId))
      .returning();

    // Авто-уведомление: отсутствие (если статус стал absent)
    if (beforeStatus !== "absent" && validated.status === "absent") {
      const q = createNotificationsQueue();
      await q.add(
        "absence_marked",
        { type: "absence_marked", organizationId, attendanceId },
        {
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          jobId: `absence-${attendanceId}`,
          removeOnComplete: 1000,
          removeOnFail: 5000,
        }
      );
    }

    return c.json({
      success: true,
      record: updated,
    }, 200);
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Attendance] Ошибка валидации:", error.errors);
      return c.json({ error: "Ошибка валидации данных", details: error.errors }, 400);
    }
    console.error("[Attendance] PATCH /api/attendance/:id - Ошибка:", error);
    return c.json({ error: "Не удалось обновить посещаемость" }, 500);
  }
}

/**
 * POST /api/attendance/:id/report
 * Репорт от ученика/родителя (болезнь/опоздание/предупреждение) -> Telegram (родителям, тренеру, админу)
 */
export async function reportAttendanceHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const requesterUserId = c.get("userId");
    const attendanceId = c.req.param("id");

    if (!memberId || !organizationId || !requesterUserId || !attendanceId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const body = await c.req.json();
    const validated = attendanceReportDto.parse(body);

    // Достаём attendance + event + student user
    const rows = await db
      .select({
        attendanceId: attendance.id,
        studentMemberId: attendance.studentId,
        status: attendance.status,
        eventId: events.id,
        eventTitle: events.title,
        eventStart: events.startTime,
        activityId: events.activityId,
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

    if (rows.length === 0) {
      return c.json({ error: "Запись посещаемости не найдена" }, 404);
    }

    const a = rows[0];

    // Проверяем, что репортит сам ученик или его родитель
    const isStudent = requesterUserId === a.studentUserId;
    let isParent = false;
    if (!isStudent) {
      const [rel] = await db
        .select()
        .from(userRelationships)
        .where(and(eq(userRelationships.parentId, requesterUserId), eq(userRelationships.childId, a.studentUserId)))
        .limit(1);
      isParent = Boolean(rel);
    }

    if (!isStudent && !isParent) {
      return c.json({ error: "Нет прав на отправку сообщения по этому ученику" }, 403);
    }

    // Родители ученика (все)
    const parentRows = await db
      .select({ parentId: userRelationships.parentId })
      .from(userRelationships)
      .where(eq(userRelationships.childId, a.studentUserId));
    const parentUserIds = parentRows.map((r) => r.parentId);

    // Админы + owner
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
    const adminUserIds = adminRows.map((r) => r.userId);

    // Тренеры занятия: eventStaff.memberId (если есть) иначе activityAssignments.memberId
    const trainerMemberIds = new Set<string>();

    const eventStaff = (a.eventStaff ?? []) as Array<{ memberId?: string | null }>;
    for (const s of eventStaff) {
      if (s?.memberId) trainerMemberIds.add(s.memberId);
    }

    if (trainerMemberIds.size === 0 && a.activityId) {
      const assigned = await db
        .select({ memberId: activityAssignments.memberId })
        .from(activityAssignments)
        .where(and(eq(activityAssignments.activityId, a.activityId), isNotNull(activityAssignments.memberId)));

      assigned.forEach((x) => {
        if (x.memberId) trainerMemberIds.add(x.memberId);
      });
    }

    let trainerUserIds: string[] = [];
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
      trainerUserIds = trainers.map((t) => t.userId);
    }

    const recipientUserIds = Array.from(
      new Set<string>([...parentUserIds, ...adminUserIds, ...trainerUserIds])
    );

    const typeLabel =
      validated.type === "illness"
        ? "Болезнь"
        : validated.type === "late"
          ? "Опоздание"
          : "Предупреждение об отсутствии";

    const comment = validated.comment?.trim();
    const text =
      `🔔 ${typeLabel}\n` +
      `Ученик: ${a.studentName}\n` +
      `Занятие: ${a.eventTitle}\n` +
      `Начало: ${formatRuDateTime(a.eventStart)}\n` +
      (comment ? `Комментарий: ${comment}\n` : "");

    // История/аудит как campaign
    const [campaign] = await db
      .insert(notificationCampaigns)
      .values({
        organizationId,
        createdByMemberId: memberId,
        type: "attendance_report",
        recipientGroup: "custom",
        channel: "telegram",
        message: text,
        metadata: { attendanceId: a.attendanceId, eventId: a.eventId, reportType: validated.type },
      })
      .returning();

    const q = createTelegramQueue();
    const jobs: Array<{ deliveryId: string; chatId: string; text: string }> = [];

    for (const uid of recipientUserIds) {
      const [link] = await db
        .select({ chatId: telegramLinks.chatId })
        .from(telegramLinks)
        .where(
          and(
            eq(telegramLinks.userId, uid),
            or(eq(telegramLinks.organizationId, organizationId), isNull(telegramLinks.organizationId)),
            isNull(telegramLinks.revokedAt)
          )
        )
        .limit(1);

      if (!link?.chatId) {
        await db.insert(notificationDeliveries).values({
          campaignId: campaign.id,
          organizationId,
          userId: uid,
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
          organizationId,
          userId: uid,
          channel: "telegram",
          status: "queued",
        })
        .returning();

      jobs.push({ deliveryId: delivery.id, chatId: link.chatId, text });
    }

    await Promise.all(
      jobs.map((j) =>
        q.add(
          "send",
          { deliveryId: j.deliveryId, chatId: j.chatId, text: j.text },
          {
            attempts: 5,
            backoff: { type: "exponential", delay: 2000 },
            // BullMQ запрещает ':' в custom jobId
            jobId: `delivery-${j.deliveryId}`,
          }
        )
      )
    );

    return c.json({ success: true, queued: jobs.length }, 200);
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Attendance] Ошибка валидации:", error.errors);
      return c.json({ error: "Ошибка валидации данных", details: error.errors }, 400);
    }
    console.error("[Attendance] POST /api/attendance/:id/report - Ошибка:", error);
    return c.json({ error: "Не удалось отправить сообщение" }, 500);
  }
}

/**
 * GET /api/attendance/history
 * История посещаемости с фильтрацией
 */
export async function getAttendanceHistoryHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверяем права на просмотр истории
    const member = await getMemberWithPermissions(memberId);
    if (!member) {
      return c.json({ error: "Участник не найден" }, 404);
    }

    const permissions = member.effectivePermissions;
    if (!permissions?.attendance?.viewHistory) {
      return c.json({ error: "Нет прав на просмотр истории посещаемости" }, 403);
    }

    // Парсим query параметры
    const query = c.req.query();
    const validated = attendanceHistoryQuerySchema.parse(query);

    // Строим условия для фильтрации
    const conditions = [eq(events.organizationId, organizationId)];

    // Фильтр по eventId
    if (validated.eventId) {
      conditions.push(eq(attendance.eventId, validated.eventId));
    }

    // Фильтр по studentId
    if (validated.studentId) {
      conditions.push(eq(attendance.studentId, validated.studentId));
    }

    // Фильтр по статусу
    if (validated.status) {
      conditions.push(eq(attendance.status, validated.status));
    }

    // Фильтр по датам (по дате события)
    if (validated.startDate) {
      conditions.push(gte(events.startTime, validated.startDate));
    }
    if (validated.endDate) {
      conditions.push(lte(events.startTime, validated.endDate));
    }

    // Фильтр по activityId
    if (validated.activityId) {
      conditions.push(eq(events.activityId, validated.activityId));
    }

    // Фильтр по participantGroupId (через activity_assignments)
    if (validated.participantGroupId) {
      const cohortActivities = await db
        .select({ activityId: activityAssignments.activityId })
        .from(activityAssignments)
        .where(eq(activityAssignments.participantGroupId, validated.participantGroupId));

      const activityIds = cohortActivities
        .map(a => a.activityId)
        .filter((id): id is string => id !== null);

      if (activityIds.length > 0) {
        conditions.push(inArray(events.activityId, activityIds));
      } else {
        // Если нет активностей для когорты, возвращаем пустой результат
        conditions.push(eq(events.id, "00000000-0000-0000-0000-000000000000"));
      }
    }

    // Применяем scope-based фильтрацию для событий (если не Owner)
    const scopeFilter = await applyEventScopeFilter(memberId, organizationId);
    if (scopeFilter) {
      conditions.push(scopeFilter);
    }

    // Получаем записи посещаемости с JOIN к событиям, студентам и пользователям
    const history = await db
      .select({
        id: attendance.id,
        eventId: attendance.eventId,
        studentId: attendance.studentId,
        status: attendance.status,
        paymentId: attendance.paymentId,
        updatedAt: attendance.updatedAt,
        event: {
          id: events.id,
          title: events.title,
          startTime: events.startTime,
          endTime: events.endTime,
          locationId: events.locationId,
          activityId: events.activityId,
        },
        student: {
          id: organizationMembers.id,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
        },
      })
      .from(attendance)
      .innerJoin(events, eq(attendance.eventId, events.id))
      .innerJoin(organizationMembers, eq(attendance.studentId, organizationMembers.id))
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(...conditions))
      .orderBy(desc(events.startTime), desc(attendance.updatedAt))
      .limit(validated.limit || 100)
      .offset(validated.offset || 0);

    // Получаем общее количество записей для пагинации
    const totalCount = await db
      .select({ count: sql<number>`count(*)` })
      .from(attendance)
      .innerJoin(events, eq(attendance.eventId, events.id))
      .innerJoin(organizationMembers, eq(attendance.studentId, organizationMembers.id))
      .where(and(...conditions));

    return c.json({
      records: history,
      pagination: {
        total: Number(totalCount[0]?.count || 0),
        limit: validated.limit || 100,
        offset: validated.offset || 0,
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Attendance] Ошибка валидации:", error.errors);
      return c.json({ error: "Ошибка валидации параметров", details: error.errors }, 400);
    }
    console.error("[Attendance] GET /api/attendance/history - Ошибка:", error);
    return c.json({ error: "Не удалось получить историю посещаемости" }, 500);
  }
}
