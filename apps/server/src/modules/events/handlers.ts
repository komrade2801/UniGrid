import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import { events, activities, participantGroups, participantGroupMembers, organizations, organizationMembers, users, activityAssignments, attendance, payments, locations, roles, type EventStaff } from "@shared/schema";
import { eq, and, or, gte, lte, inArray, isNotNull, count, sql } from "drizzle-orm";
import { createEventDto, updateEventDto } from "./dto.js";
import { applyEventScopeFilter } from "../../lib/scope-filtering.js";
import { canAccessEvent, getMemberWithPermissions, canAccessActivity, canAccessCohort } from "../../lib/access-control.js";
import { createNotificationsQueue } from "../../lib/queues.js";

const db = getDb();

function classReminderJobId(eventId: string) {
  return `class-reminder-${eventId}`;
}

function legacyClassReminderJobId(eventId: string) {
  return `class-reminder-60m-${eventId}`;
}

async function getOrgClassReminderHoursBefore(organizationId: string): Promise<number> {
  const [org] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);

  const raw = (org?.settings as any)?.notifications?.classReminderHoursBefore;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.min(12, Math.max(1, Math.trunc(n)));
}

async function scheduleClassReminder(args: { organizationId: string; eventId: string; startTime: Date }) {
  const hoursBefore = await getOrgClassReminderHoursBefore(args.organizationId);
  const sendAt = args.startTime.getTime() - hoursBefore * 60 * 60 * 1000;
  const delay = sendAt - Date.now();
  if (delay <= 0) return;

  const q = createNotificationsQueue();
  await q.add(
    "class_reminder",
    { type: "class_reminder", organizationId: args.organizationId, eventId: args.eventId, hoursBefore },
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

async function unscheduleClassReminder(eventId: string) {
  const q = createNotificationsQueue();
  const job = await q.getJob(classReminderJobId(eventId));
  if (job) await job.remove();

  // Backward compatibility: remove legacy scheduled job ids too
  const legacyJob = await q.getJob(legacyClassReminderJobId(eventId));
  if (legacyJob) await legacyJob.remove();
}

/**
 * Тип для информации о тренерах события
 */
type TrainerInfo = {
  eventStaff?: Array<{ memberId: string; name: string; role: string; customRate?: number }>;
  fromActivity?: Array<{ memberId: string; name: string }>;
};

/**
 * Резолвить имена тренеров для события
 */
async function resolveEventTrainers(event: typeof events.$inferSelect): Promise<TrainerInfo | null> {
  const trainerInfo: TrainerInfo = {};

  // 1. Резолвим тренеров из eventStaff
  if (event.eventStaff && Array.isArray(event.eventStaff) && event.eventStaff.length > 0) {
    const staff = event.eventStaff as EventStaff[];
    const memberIds = staff.map(s => s.memberId);

    if (memberIds.length > 0) {
      const staffMembers = await db
        .select({
          id: organizationMembers.id,
          name: users.fullName,
        })
        .from(organizationMembers)
        .innerJoin(users, eq(organizationMembers.userId, users.id))
        .where(inArray(organizationMembers.id, memberIds));

      const memberMap = new Map(staffMembers.map(m => [m.id, m.name]));

      trainerInfo.eventStaff = staff.map(s => ({
        memberId: s.memberId,
        name: memberMap.get(s.memberId) || "Неизвестный тренер",
        role: s.role,
        customRate: s.customRate,
      }));
    }
  }

  // 2. Если нет eventStaff, но есть activityId - получаем тренеров из activity_assignments
  // (напрямую привязанные + из групп)
  if (!trainerInfo.eventStaff && event.activityId) {
    // 2.1. Получаем сотрудников, напрямую привязанных к секции
    const directAssignments = await db
      .select({
        memberId: activityAssignments.memberId,
        userName: users.fullName,
      })
      .from(activityAssignments)
      .innerJoin(organizationMembers, eq(activityAssignments.memberId, organizationMembers.id))
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(
        and(
          eq(activityAssignments.activityId, event.activityId),
          isNotNull(activityAssignments.memberId)
        )
      );

    // 2.2. Получаем группы, привязанные к секции
    const cohortAssignments = await db
      .select({ participantGroupId: activityAssignments.participantGroupId })
      .from(activityAssignments)
      .where(
        and(
          eq(activityAssignments.activityId, event.activityId),
          isNotNull(activityAssignments.participantGroupId)
        )
      );

    const cohortIds = cohortAssignments
      .map(a => a.participantGroupId)
      .filter((id): id is string => id !== null);

    // 2.3. Получаем сотрудников из групп
    let staffFromCohorts: Array<{ memberId: string; userName: string }> = [];
    if (cohortIds.length > 0) {
      const cohortStaff = await db
        .select({
          memberId: participantGroupMembers.memberId,
          userName: users.fullName,
          roleName: roles.name,
        })
        .from(participantGroupMembers)
        .innerJoin(organizationMembers, eq(participantGroupMembers.memberId, organizationMembers.id))
        .innerJoin(users, eq(organizationMembers.userId, users.id))
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(
          and(
            inArray(participantGroupMembers.participantGroupId, cohortIds),
            eq(organizationMembers.organizationId, event.organizationId),
            eq(organizationMembers.isActive, true),
            // Только сотрудники (не студенты)
            or(eq(roles.name, "Owner"), eq(roles.name, "Admin"), eq(roles.name, "Trainer"))
          )
        );

      staffFromCohorts = cohortStaff.map(s => ({
        memberId: s.memberId,
        userName: s.userName || "Неизвестный сотрудник",
      }));
    }

    // 2.4. Объединяем всех сотрудников (напрямую + из групп)
    const allStaff = [
      ...directAssignments.map(a => ({
        memberId: a.memberId!,
        name: a.userName || "Неизвестный тренер",
      })),
      ...staffFromCohorts.map(s => ({
        memberId: s.memberId,
        name: s.userName,
      })),
    ];

    // Убираем дубликаты
    const uniqueStaff = Array.from(
      new Map(allStaff.map(s => [s.memberId, s])).values()
    );

    if (uniqueStaff.length > 0) {
      trainerInfo.fromActivity = uniqueStaff;
    }
  }

  // Возвращаем null, если нет информации о тренерах
  if (!trainerInfo.eventStaff && !trainerInfo.fromActivity) {
    return null;
  }

  return trainerInfo;
}

/**
 * Автоматически обновляет статус события на "completed", если оно прошло
 */
async function ensureEventStatusIsCorrect(event: typeof events.$inferSelect): Promise<void> {
  // Обновляем только события со статусом "scheduled"
  if (event.status !== "scheduled") return;

  const now = new Date();
  const endTime = event.endTime instanceof Date 
    ? event.endTime 
    : new Date(event.endTime);

  // Если событие прошло (endTime < now), обновляем статус
  if (endTime < now) {
    await db
      .update(events)
      .set({ status: "completed" })
      .where(eq(events.id, event.id));
  }
}

/**
 * GET /api/events
 * Список событий с фильтрацией по дате и правам доступа
 */
export async function listEventsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const start = c.req.query("start");
    const end = c.req.query("end");
    const activityId = c.req.query("activityId");
    const participantGroupId = c.req.query("participantGroupId");
    const groupId = c.req.query("groupId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const scopeFilter = await applyEventScopeFilter(memberId, organizationId);
    if (!scopeFilter) {
      return c.json({ error: "Нет прав на просмотр расписания" }, 403);
    }

    const conditions = [scopeFilter];
    
    if (start) {
      conditions.push(gte(events.startTime, new Date(start)));
    }
    if (end) {
      conditions.push(lte(events.endTime, new Date(end)));
    }
    if (activityId) {
      conditions.push(eq(events.activityId, activityId));
    }
    if (groupId) {
      conditions.push(eq(events.groupId, groupId));
    }
    
    // Фильтрация по participantGroupId через activity_assignments
    // Events are linked to participant groups through activities via activity_assignments
    // Показываем только события, привязанные к тренировкам (с activityId)
    if (participantGroupId) {
      // Найти все activities, привязанные к этой когорте
      const cohortActivities = await db
        .select({ activityId: activityAssignments.activityId })
        .from(activityAssignments)
        .where(eq(activityAssignments.participantGroupId, participantGroupId));
      
      const activityIds = cohortActivities.map(a => a.activityId).filter((id): id is string => id !== null);
      
      if (activityIds.length > 0) {
        // Показываем только события, которые привязаны к тренировкам когорты
        // и имеют activityId (исключаем разовые события без привязки к тренировке)
        conditions.push(
          and(
            isNotNull(events.activityId),
            inArray(events.activityId, activityIds)
          )
        );
      } else {
        // Если нет активностей для когорты, возвращаем пустой результат
        conditions.push(eq(events.id, "00000000-0000-0000-0000-000000000000"));
      }
    }

    const eventsList = await db.select().from(events).where(and(...conditions));
    
    // Автоматически обновляем статусы прошедших событий
    const now = new Date();
    const eventsToUpdate = eventsList.filter(event => {
      if (event.status !== "scheduled") return false;
      const endTime = event.endTime instanceof Date 
        ? event.endTime 
        : new Date(event.endTime);
      return endTime < now;
    });

    if (eventsToUpdate.length > 0) {
      const eventIds = eventsToUpdate.map(e => e.id);
      await db
        .update(events)
        .set({ status: "completed" })
        .where(
          and(
            inArray(events.id, eventIds),
            eq(events.status, "scheduled")
          )
        );
    }

    // Перезагружаем события после возможного обновления
    const updatedEventsList = await db.select().from(events).where(and(...conditions));
    const eventIds = updatedEventsList.map((e) => e.id);

    // Количество учеников по каждому событию (все записи в attendance с любым статусом)
    const attendanceCounts =
      eventIds.length > 0
        ? await db
            .select({
              eventId: attendance.eventId,
              count: sql<number>`count(*)`,
            })
            .from(attendance)
            .where(inArray(attendance.eventId, eventIds))
            .groupBy(attendance.eventId)
        : [];
    const attendanceCountMap = new Map(attendanceCounts.map((a) => [a.eventId, Number(a.count)]));

    // Резолвим имена тренеров для каждого события
    const eventsWithTrainers = await Promise.all(
      updatedEventsList.map(async (event) => {
        const trainerInfo = await resolveEventTrainers(event);
        return {
          ...event,
          trainerInfo,
          attendanceCount: attendanceCountMap.get(event.id) ?? 0,
        };
      })
    );

    return c.json(eventsWithTrainers);
  } catch (error) {
    console.error("[Events] GET /api/events - Ошибка:", error);
    return c.json({ error: "Не удалось получить список событий" }, 500);
  }
}

/**
 * GET /api/events/:id
 */
export async function getEventHandler(c: Context) {
  try {
    const id = c.req.param("id");
    const memberId = c.get("memberId");

    const canView = await canAccessEvent(memberId, id, "view");
    if (!canView) return c.json({ error: "Нет доступа к событию" }, 403);

    const [event] = await db.select().from(events).where(eq(events.id, id));
    if (!event) return c.json({ error: "Событие не найдено" }, 404);

    // Автоматически обновляем статус, если событие прошло
    await ensureEventStatusIsCorrect(event);

    // Перезагружаем событие после возможного обновления
    const [updatedEvent] = await db.select().from(events).where(eq(events.id, id));

    // Получаем название локации
    let locationName: string | null = null;
    if (updatedEvent.locationId) {
      const [location] = await db
        .select({ name: locations.name })
        .from(locations)
        .where(eq(locations.id, updatedEvent.locationId))
        .limit(1);
      locationName = location?.name || null;
    }

    // Резолвим имена тренеров для события
    const trainerInfo = await resolveEventTrainers(updatedEvent);
    const eventWithTrainer = {
      ...updatedEvent,
      trainerInfo,
      locationName, // Добавляем название локации
    };

    return c.json(eventWithTrainer);
  } catch (error) {
    console.error(`[Events] GET /api/events/${c.req.param("id")} - Ошибка:`, error);
    return c.json({ error: "Ошибка при получении события" }, 500);
  }
}

/**
 * POST /api/events
 */
export async function createEventHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const body = await c.req.json();
    
    // Логирование для отладки (только в development)
    if (process.env.NODE_ENV === "development") {
      console.log("[Events] POST /api/events - Body received:", JSON.stringify(body, null, 2));
    }
    
    const result = createEventDto.safeParse(body);
    if (!result.success) {
      const errorDetails = result.error.flatten();
      console.error("[Events] POST /api/events - Validation error:", JSON.stringify(errorDetails, null, 2));
      return c.json({ error: "Ошибка валидации", details: errorDetails }, 400);
    }

    const data = result.data;

    // Проверка прав на создание событий
    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions.schedule?.create) {
      return c.json({ error: "Нет прав на создание событий" }, 403);
    }

    // Проверка доступа к контексту (Activity)
    // Note: Events are linked to participant groups through activities via activity_assignments,
    // not directly through participantGroupId field
    if (data.activityId) {
      if (!await canAccessActivity(memberId, data.activityId, "view")) {
        return c.json({ error: "Нет доступа к указанной активности" }, 403);
      }
    }

    // Извлекаем studentIds из данных (они не должны попасть в таблицу events)
    const { studentIds, ...eventData } = data;

    // Если указан activityId и цвет не указан в materials, переносим цвет из activity
    if (data.activityId && (!data.materials || !(data.materials as any).color)) {
      const [activity] = await db
        .select()
        .from(activities)
        .where(eq(activities.id, data.activityId))
        .limit(1);
      
      if (activity && activity.materials) {
        const activityMaterials = activity.materials as any;
        if (activityMaterials.color) {
          // Мержим materials: сохраняем существующие поля и добавляем цвет
          eventData.materials = {
            ...(data.materials || {}),
            color: activityMaterials.color,
          };
        }
      }
    }

    const [newEvent] = await db.insert(events).values({
      ...eventData,
      organizationId,
    }).returning();

    // Автоматическое создание attendance из когорт и напрямую привязанных учеников, если указан activityId
    const studentsToAdd: string[] = [];
    
    if (data.activityId) {
      // 1. Получаем учеников, привязанных напрямую к секции (с проверкой роли)
      const directStudentAssignments = await db
        .select({ 
          memberId: activityAssignments.memberId,
          roleName: roles.name,
        })
        .from(activityAssignments)
        .innerJoin(organizationMembers, eq(activityAssignments.memberId, organizationMembers.id))
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(
          and(
            eq(activityAssignments.activityId, data.activityId),
            isNotNull(activityAssignments.memberId),
            eq(organizationMembers.organizationId, organizationId),
            eq(organizationMembers.isActive, true),
            eq(roles.name, "Student")
          )
        );

      // Добавляем учеников, привязанных напрямую
      directStudentAssignments.forEach(a => {
        if (a.memberId) {
          studentsToAdd.push(a.memberId);
        }
      });

      // 2. Находим все когорты, привязанные к активности
      const cohortAssignments = await db
        .select({ participantGroupId: activityAssignments.participantGroupId })
        .from(activityAssignments)
        .where(
          and(
            eq(activityAssignments.activityId, data.activityId),
            isNotNull(activityAssignments.participantGroupId)
          )
        );

      const cohortIds = cohortAssignments
        .map(a => a.participantGroupId)
        .filter((id): id is string => id !== null);

      if (cohortIds.length > 0) {
        // Получаем всех участников этих когорт
        const cohortMembers = await db
          .select({ memberId: participantGroupMembers.memberId })
          .from(participantGroupMembers)
          .where(inArray(participantGroupMembers.participantGroupId, cohortIds));

        cohortMembers.forEach(m => studentsToAdd.push(m.memberId));
      }
    }

    // Добавляем студентов из studentIds (если указаны вручную)
    if (studentIds && studentIds.length > 0) {
      studentsToAdd.push(...studentIds);
    }

    // Создаем записи attendance для всех студентов со статусом "booked"
    // ВАЖНО: проверяем на дубли, чтобы не создавать записи для студентов, которые уже есть
    if (studentsToAdd.length > 0) {
      // Убираем дубликаты
      const uniqueStudentIds = [...new Set(studentsToAdd)];
      
      // Проверяем, что все studentIds - это действительно студенты с ролью "Student"
      const students = await db
        .select({ id: organizationMembers.id })
        .from(organizationMembers)
        .innerJoin(users, eq(organizationMembers.userId, users.id))
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(
          and(
            inArray(organizationMembers.id, uniqueStudentIds),
            eq(organizationMembers.organizationId, organizationId),
            eq(organizationMembers.isActive, true),
            eq(roles.name, "Student")
          )
        );

      // Проверяем существующие записи attendance для этого события
      const existingAttendance = await db
        .select({ studentId: attendance.studentId })
        .from(attendance)
        .where(eq(attendance.eventId, newEvent.id));

      const existingStudentIds = new Set(existingAttendance.map(a => a.studentId));

      // Создаем только для студентов, которых еще нет в attendance
      const studentsToInsert = students.filter(student => !existingStudentIds.has(student.id));

      if (studentsToInsert.length > 0) {
        await db.insert(attendance).values(
          studentsToInsert.map(student => ({
            eventId: newEvent.id,
            studentId: student.id,
            status: "booked" as const,
          }))
        );
      }
    }

    // Планируем напоминание за 1 час (авто-логика будет проверена в воркере по настройкам организации/пользователя)
    await scheduleClassReminder({ organizationId, eventId: newEvent.id, startTime: new Date(newEvent.startTime) });

    return c.json(newEvent, 201);
  } catch (error) {
    console.error("[Events] POST /api/events - Ошибка:", error);
    return c.json({ error: "Не удалось создать событие" }, 500);
  }
}

/**
 * PATCH /api/events/:id
 */
export async function updateEventHandler(c: Context) {
  try {
    const id = c.req.param("id");
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const body = await c.req.json();

    const result = updateEventDto.safeParse(body);
    if (!result.success) {
      return c.json({ error: "Ошибка валидации", details: result.error.flatten() }, 400);
    }

    const canEdit = await canAccessEvent(memberId, id, "edit");
    if (!canEdit) return c.json({ error: "Нет прав на редактирование этого события" }, 403);

    const [before] = await db.select().from(events).where(eq(events.id, id)).limit(1);

    // Извлекаем studentIds из данных (они не должны попасть в таблицу events)
    const { studentIds, ...eventData } = result.data;

    const [updatedEvent] = await db
      .update(events)
      .set(eventData)
      .where(eq(events.id, id))
      .returning();

    // Обрабатываем обновление студентов, если указаны studentIds
    if (studentIds !== undefined) {
      // Получаем существующие записи attendance
      const existingAttendance = await db
        .select({ studentId: attendance.studentId })
        .from(attendance)
        .where(eq(attendance.eventId, id));

      const existingStudentIds = new Set(existingAttendance.map(a => a.studentId));
      const newStudentIds = new Set(studentIds);

      // Находим студентов для добавления (есть в studentIds, но нет в attendance)
      const studentsToAdd = studentIds.filter(id => !existingStudentIds.has(id));

      // Находим студентов для удаления (есть в attendance, но нет в studentIds)
      // ВАЖНО: удаляем только тех, кто был добавлен напрямую (не из когорт/секции)
      // Для этого проверяем, есть ли событие связано с Activity
      const [event] = await db
        .select({ activityId: events.activityId })
        .from(events)
        .where(eq(events.id, id))
        .limit(1);

      let studentsToRemove: string[] = [];
      if (event?.activityId) {
        // Если событие связано с Activity, получаем студентов из когорт и напрямую привязанных
        const studentsFromActivity = new Set<string>();

        // Получаем студентов из когорт
        const cohortAssignments = await db
          .select({ participantGroupId: activityAssignments.participantGroupId })
          .from(activityAssignments)
          .where(
            and(
              eq(activityAssignments.activityId, event.activityId),
              isNotNull(activityAssignments.participantGroupId)
            )
          );

        const cohortIds = cohortAssignments
          .map(a => a.participantGroupId)
          .filter((id): id is string => id !== null);

        if (cohortIds.length > 0) {
          const cohortMembers = await db
            .select({ memberId: participantGroupMembers.memberId })
            .from(participantGroupMembers)
            .where(inArray(participantGroupMembers.participantGroupId, cohortIds));

          cohortMembers.forEach(m => studentsFromActivity.add(m.memberId));
        }

        // Получаем напрямую привязанных студентов
        const directStudentAssignments = await db
          .select({ memberId: activityAssignments.memberId })
          .from(activityAssignments)
          .innerJoin(organizationMembers, eq(activityAssignments.memberId, organizationMembers.id))
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(
            and(
              eq(activityAssignments.activityId, event.activityId),
              isNotNull(activityAssignments.memberId),
              eq(organizationMembers.organizationId, organizationId),
              eq(roles.name, "Student")
            )
          );

        directStudentAssignments.forEach(a => {
          if (a.memberId) {
            studentsFromActivity.add(a.memberId);
          }
        });

        // Удаляем только тех, кто не из Activity (добавлены напрямую к событию)
        studentsToRemove = Array.from(existingStudentIds).filter(
          id => !newStudentIds.has(id) && !studentsFromActivity.has(id)
        );
      } else {
        // Если событие не связано с Activity, удаляем всех, кого нет в новом списке
        studentsToRemove = Array.from(existingStudentIds).filter(id => !newStudentIds.has(id));
      }

      // Удаляем студентов
      if (studentsToRemove.length > 0) {
        await db
          .delete(attendance)
          .where(
            and(
              eq(attendance.eventId, id),
              inArray(attendance.studentId, studentsToRemove)
            )
          );
      }

      // Добавляем новых студентов (проверяем на дубли)
      if (studentsToAdd.length > 0) {
        const uniqueStudentIds = [...new Set(studentsToAdd)];

        // Проверяем, что все studentIds - это действительно студенты
        const students = await db
          .select({ id: organizationMembers.id })
          .from(organizationMembers)
          .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
          .where(
            and(
              inArray(organizationMembers.id, uniqueStudentIds),
              eq(organizationMembers.organizationId, organizationId),
              eq(organizationMembers.isActive, true),
              eq(roles.name, "Student")
            )
          );

        // Создаем только для студентов, которых еще нет в attendance
        const studentsToInsert = students.filter(student => !existingStudentIds.has(student.id));

        if (studentsToInsert.length > 0) {
          await db.insert(attendance).values(
            studentsToInsert.map(student => ({
              eventId: id,
              studentId: student.id,
              status: "booked" as const,
            }))
          );
        }
      }
    }

    // Перепланирование/отмена напоминания
    if (organizationId) {
      const startChanged = before?.startTime?.getTime?.() !== updatedEvent.startTime?.getTime?.();
      const canceledNow = updatedEvent.status === "canceled";
      if (canceledNow) {
        await unscheduleClassReminder(id);
      } else if (startChanged) {
        await unscheduleClassReminder(id);
        await scheduleClassReminder({ organizationId, eventId: id, startTime: new Date(updatedEvent.startTime) });
      }
    }

    return c.json(updatedEvent);
  } catch (error) {
    console.error(`[Events] PATCH /api/events/${c.req.param("id")} - Ошибка:`, error);
    return c.json({ error: "Не удалось обновить событие" }, 500);
  }
}

/**
 * DELETE /api/events/:id
 */
export async function deleteEventHandler(c: Context) {
  try {
    const id = c.req.param("id");
    const memberId = c.get("memberId");

    // Для удаления нужны права edit на событие (или отдельное delete permission)
    // В canAccessEvent мы проверяем 'edit' | 'view'. Можно добавить 'delete' в будущем.
    // Пока используем 'edit' как proxy для modification rights, но проверим также глобальное право schedule.delete
    
    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions.schedule?.delete) {
      return c.json({ error: "Нет глобальных прав на удаление событий" }, 403);
    }

    const canEdit = await canAccessEvent(memberId, id, "edit");
    if (!canEdit) return c.json({ error: "Нет доступа к этому событию" }, 403);

    // Проверка на наличие платежей (attendance удаляем каскадно)
    const [paymentStats] = await db
      .select({ count: count() })
      .from(payments)
      .where(eq(payments.eventId, id));

    const paymentCount = paymentStats?.count ?? 0;

    // Если есть платежи, возвращаем 409 с деталями
    if (paymentCount > 0) {
      return c.json({
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE",
        message: `Невозможно удалить событие. Найдено ${paymentCount} платежей. Удаление приведет к потере финансовой отчетности.`,
        details: {
          paymentCount,
        }
      }, 409);
    }

    // Транзакция: удаляем attendance, затем событие
    // Используем транзакцию для атомарности операции
    await db.transaction(async (tx) => {
      // Шаг 1: Удалить все записи посещаемости этого события
      await tx.delete(attendance).where(eq(attendance.eventId, id));
      
      // Шаг 2: Удалить само событие
      await tx.delete(events).where(eq(events.id, id));
    });

    // Снимаем запланированное напоминание (если было)
    await unscheduleClassReminder(id);

    return c.json({ success: true });
  } catch (error) {
    console.error(`[Events] DELETE /api/events/${c.req.param("id")} - Ошибка:`, error);
    
    // Дополнительная проверка на RESTRICT constraints (на случай, если pre-check не сработал)
    // PostgreSQL код ошибки для foreign key constraint violation
    if (error instanceof Error && ((error as any).code === '23503' || error.message.includes("constraint"))) {
      return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE",
        message: "Невозможно удалить событие: обнаружены связанные данные (посещаемость или оплаты). Рекомендуется архивировать событие вместо удаления.",
        details: {
          code: (error as any).code || "CONSTRAINT_VIOLATION",
        }
      }, 409);
    }
    
    return c.json({ error: "Не удалось удалить событие" }, 500);
  }
}

/**
 * DELETE /api/events/:id/attendees/:studentId
 * Удаление ученика из занятия (отмена записи)
 */
export async function removeEventAttendeeHandler(c: Context) {
  try {
    const eventId = c.req.param("id");
    const studentId = c.req.param("studentId");
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!eventId || !studentId) {
      return c.json({ error: "Не указаны eventId или studentId" }, 400);
    }

    // Проверка прав на редактирование события
    const canEdit = await canAccessEvent(memberId, eventId, "edit");
    if (!canEdit) {
      return c.json({ error: "Нет прав на редактирование этого события" }, 403);
    }

    // Проверяем, что событие существует и принадлежит организации
    const [event] = await db
      .select()
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.organizationId, organizationId)))
      .limit(1);

    if (!event) {
      return c.json({ error: "Событие не найдено" }, 404);
    }

    // Проверяем, что запись attendance существует
    // ВАЖНО: attendance является единственным источником истины для списка студентов
    // Запись должна существовать, если студент отображается в списке
    const [attendanceRecord] = await db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.eventId, eventId),
          eq(attendance.studentId, studentId)
        )
      )
      .limit(1);

    if (!attendanceRecord) {
      return c.json({ error: "Ученик не записан на это занятие" }, 404);
    }

    // Проверка для прошедших событий: если есть платеж, удаление запрещено
    const eventStartTime = event.startTime instanceof Date 
      ? event.startTime 
      : new Date(event.startTime);
    const now = new Date();
    const isPastEvent = eventStartTime < now;

    if (isPastEvent && attendanceRecord.paymentId) {
      return c.json({ 
        error: "Невозможно удалить: запись связана с платежом. Для прошедших событий с оплатой удаление запрещено." 
      }, 400);
    }

    // Удаляем запись attendance
    // Для будущих событий - всегда можно удалить
    // Для прошедших событий - можно удалить только если нет платежа
    await db
      .delete(attendance)
      .where(
        and(
          eq(attendance.eventId, eventId),
          eq(attendance.studentId, studentId)
        )
      );

    return c.json({ success: true });
  } catch (error) {
    console.error(`[Events] DELETE /api/events/${c.req.param("id")}/attendees/${c.req.param("studentId")} - Ошибка:`, error);
    return c.json({ error: "Не удалось удалить ученика из занятия" }, 500);
  }
}
