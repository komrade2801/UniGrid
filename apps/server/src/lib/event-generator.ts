import { createRequire } from "module";
import { getDb } from "../db/index.js";
import { fromZonedTime } from "date-fns-tz";

const require = createRequire(import.meta.url);
const { RRule } = require("rrule");
import { 
  activities, 
  events, 
  attendance, 
  activityAssignments, 
  participantGroupMembers,
  organizationMembers,
  roles,
  organizations
} from "@shared/schema";
import { eq, and, isNotNull, inArray, gte } from "drizzle-orm";

const db = getDb();

/**
 * Интерфейс для временного слота дня недели
 */
interface DaySlot {
  dayOfWeek: number; // 0-6 (0=понедельник, 6=воскресенье)
  startTime: string; // "19:00"
  durationMinutes: number; // 60
}

/**
 * Интерфейс для конфигурации расписания
 */
interface ScheduleConfig {
  // Старый формат (для обратной совместимости)
  rrule?: string;
  startTime?: string; // Время начала (например, "19:00") - одно для всех дней
  durationMinutes?: number; // Длительность в минутах - одна для всех дней
  dtstart?: string;
  
  // Новый формат: разные временные слоты для каждого дня недели
  daySlots?: DaySlot[];
  
  activeRange?: {
    from?: string; // ISO date string (дата "С")
    to?: string; // ISO date string (дата "По")
  };
  [key: string]: any; // Для обратной совместимости
}

/**
 * Генерация событий для активности на основе RRULE
 * @param activityId - ID активности
 * @param horizonDate - Дата горизонта (до какой даты генерировать)
 * @returns Количество созданных событий
 */
export async function generateEventsForActivity(
  activityId: string,
  horizonDate: Date
): Promise<number> {
  try {
    // 1. Получаем активность с настройками организации (для timezone)
    const [activityWithOrg] = await db
      .select({
        activity: activities,
        orgSettings: organizations.settings,
      })
      .from(activities)
      .innerJoin(organizations, eq(activities.organizationId, organizations.id))
      .where(eq(activities.id, activityId))
      .limit(1);

    if (!activityWithOrg) {
      throw new Error(`Activity ${activityId} not found`);
    }

    const activity = activityWithOrg.activity;
    // Получаем timezone организации (по умолчанию UTC)
    const orgTimezone = (activityWithOrg.orgSettings as any)?.timezone || 'UTC';
    
    if (orgTimezone !== 'UTC') {
      console.log(`[EventGenerator] Using organization timezone: ${orgTimezone} for activity ${activityId}`);
    }

    // 2. Проверяем наличие расписания
    const scheduleConfig = activity.scheduleConfig as ScheduleConfig | null;
    if (!scheduleConfig || !scheduleConfig.rrule) {
      // Нет расписания - не генерируем события
      return 0;
    }

    // 3. Парсим RRULE
    let rule: RRule;
    try {
      rule = RRule.fromString(scheduleConfig.rrule);
    } catch (error) {
      console.error(`[EventGenerator] Invalid RRULE for activity ${activityId}:`, error);
      return 0;
    }

    // 4. Определяем дату начала генерации
    const now = new Date();
    let startDate = now;
    
    // Используем activeRange.from или dtstart (для обратной совместимости)
    if (scheduleConfig.activeRange?.from) {
      const fromDate = new Date(scheduleConfig.activeRange.from);
      startDate = fromDate > now ? fromDate : now;
    } else if (scheduleConfig.dtstart) {
      const dtstart = new Date(scheduleConfig.dtstart);
      // Используем более позднюю дату (dtstart или now)
      startDate = dtstart > now ? dtstart : now;
    }
    
    // Определяем дату окончания генерации (горизонт или activeRange.to)
    let endDate = horizonDate;
    if (scheduleConfig.activeRange?.to) {
      const toDate = new Date(scheduleConfig.activeRange.to);
      // Используем более раннюю дату (to или horizonDate)
      endDate = toDate < horizonDate ? toDate : horizonDate;
    }

    // 5. Получаем последнее сгенерированное событие для этой активности
    const lastEvent = await db
      .select()
      .from(events)
      .where(
        and(
          eq(events.activityId, activityId),
          eq(events.status, "scheduled")
        )
      )
      .orderBy(events.startTime)
      .limit(1);

    // Если есть последнее событие, начинаем генерацию после него
    if (lastEvent.length > 0 && lastEvent[0].startTime) {
      const lastEventDate = lastEvent[0].startTime instanceof Date 
        ? lastEvent[0].startTime 
        : new Date(lastEvent[0].startTime);
      
      if (lastEventDate > startDate) {
        startDate = new Date(lastEventDate.getTime() + 24 * 60 * 60 * 1000); // +1 день
      }
    }

    // 6. Генерируем даты по RRULE (с учетом activeRange)
    const dates = rule.between(startDate, endDate, true);
    
    if (dates.length === 0) {
      return 0;
    }

    // 7. Получаем локацию (defaultLocationId обязателен для генерации)
    if (!activity.defaultLocationId) {
      console.warn(`[EventGenerator] Activity ${activityId} has no defaultLocationId, skipping generation`);
      return 0;
    }

    // 8. Получаем участников из activity_assignments (memberId) - напрямую привязанные к секции
    // Важно: проверяем роли, чтобы разделить на сотрудников и учеников
    const directAssignments = await db
      .select({ 
        memberId: activityAssignments.memberId,
        roleName: roles.name,
      })
      .from(activityAssignments)
      .innerJoin(organizationMembers, eq(activityAssignments.memberId, organizationMembers.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(activityAssignments.activityId, activityId),
          isNotNull(activityAssignments.memberId),
          eq(organizationMembers.organizationId, activity.organizationId),
          eq(organizationMembers.isActive, true)
        )
      );

    // Разделяем на сотрудников и учеников по ролям
    const directTrainerIds: string[] = [];
    const directStudentIds: string[] = [];

    directAssignments.forEach(a => {
      if (a.memberId) {
        if (a.roleName === "Student") {
          directStudentIds.push(a.memberId);
        } else if (a.roleName === "Owner" || a.roleName === "Admin" || a.roleName === "Trainer") {
          directTrainerIds.push(a.memberId);
        }
      }
    });

    // 9. Получаем группы, привязанные к активности
    const cohortAssignments = await db
      .select({ participantGroupId: activityAssignments.participantGroupId })
      .from(activityAssignments)
      .where(
        and(
          eq(activityAssignments.activityId, activityId),
          isNotNull(activityAssignments.participantGroupId)
        )
      );

    const cohortIds = cohortAssignments
      .map(a => a.participantGroupId)
      .filter((id): id is string => id !== null);

    let studentIdsFromCohorts: string[] = [];
    const staffFromCohorts: string[] = [];
    
    // 10. Получаем всех участников групп и разделяем на студентов и сотрудников
    if (cohortIds.length > 0) {
      const cohortMembers = await db
        .select({ 
          memberId: participantGroupMembers.memberId,
          roleName: roles.name,
        })
        .from(participantGroupMembers)
        .innerJoin(organizationMembers, eq(participantGroupMembers.memberId, organizationMembers.id))
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(
          and(
            inArray(participantGroupMembers.participantGroupId, cohortIds),
            eq(organizationMembers.organizationId, activity.organizationId),
            eq(organizationMembers.isActive, true)
          )
        );

      // Разделяем на студентов и сотрудников по ролям
      cohortMembers.forEach(m => {
        if (m.roleName === "Student") {
          studentIdsFromCohorts.push(m.memberId);
        } else if (m.roleName === "Owner" || m.roleName === "Admin" || m.roleName === "Trainer") {
          staffFromCohorts.push(m.memberId);
        }
      });
    }

    // 11. Объединяем сотрудников: напрямую привязанные + из групп (без дублей)
    const allStaffIds = [...new Set([...directTrainerIds, ...staffFromCohorts])];
    
    // 11.1. Объединяем учеников: напрямую привязанные + из групп (без дублей)
    const allStudentIds = [...new Set([...directStudentIds, ...studentIdsFromCohorts])];

    // 12. Формируем eventStaff из всех сотрудников (напрямую привязанные + из групп)
    const eventStaff = allStaffIds.length > 0
      ? allStaffIds.map(memberId => ({
          memberId,
          role: "head_coach" as const, // По умолчанию главный тренер
          isAutoAssigned: true, // Помечаем как автоматически назначенный
        }))
      : [];

    // 11. Определяем, используем ли мы daySlots или старый формат
    const useDaySlots = scheduleConfig.daySlots && scheduleConfig.daySlots.length > 0;
    
    // Для обратной совместимости: если daySlots нет, используем старый формат
    const durationMinutes = scheduleConfig.durationMinutes || 60;
    const startTimeStr = scheduleConfig.startTime || "10:00"; // По умолчанию 10:00

    // 12. Создаем события и attendance в транзакции
    let createdCount = 0;

    await db.transaction(async (tx) => {
      for (const date of dates) {
        // Определяем день недели (0 = воскресенье в JS, но нам нужно 0 = понедельник)
        const jsDayOfWeek = date.getDay();
        const dayOfWeek = jsDayOfWeek === 0 ? 6 : jsDayOfWeek - 1; // Конвертируем в формат 0-6 (0=понедельник)
        
        // Получаем время и длительность для этого дня
        let eventStartTimeStr: string;
        let eventDurationMinutes: number;
        
        if (useDaySlots) {
          // Используем daySlots: ищем слот для этого дня недели
          const slot = scheduleConfig.daySlots!.find(s => s.dayOfWeek === dayOfWeek);
          if (!slot) {
            // Если слот не найден для этого дня, пропускаем (не должно происходить, но на всякий случай)
            console.warn(`[EventGenerator] No slot found for day ${dayOfWeek} in activity ${activityId}`);
            continue;
          }
          eventStartTimeStr = slot.startTime;
          eventDurationMinutes = slot.durationMinutes;
        } else {
          // Используем старый формат: одно время для всех дней
          eventStartTimeStr = startTimeStr;
          eventDurationMinutes = durationMinutes;
        }
        
        const [hours, minutes] = eventStartTimeStr.split(":").map(Number);
        
        // Получаем только дату (год, месяц, день) из date
        const year = date.getFullYear();
        const month = date.getMonth();
        const day = date.getDate();
        
        // Создаем Date объект с компонентами даты/времени
        // fromZonedTime будет интерпретировать эти компоненты как локальное время в orgTimezone
        const localDate = new Date(year, month, day, hours, minutes, 0, 0);
        
        // Конвертируем локальное время (в timezone организации) в UTC для сохранения в БД
        // fromZonedTime интерпретирует компоненты localDate (год, месяц, день, час, минута) 
        // как локальное время в orgTimezone и возвращает Date в UTC
        const eventStartTime = fromZonedTime(localDate, orgTimezone);

        // Проверяем, нет ли уже события на эту дату и время (с допуском ±1 минута)
        const existingEvents = await tx
          .select()
          .from(events)
          .where(
            eq(events.activityId, activityId)
          );

        // Фильтруем в памяти для точной проверки (в пределах 1 минуты)
        const hasExisting = existingEvents.some(event => {
          const eventStart = event.startTime instanceof Date 
            ? event.startTime 
            : new Date(event.startTime);
          const diff = Math.abs(eventStart.getTime() - eventStartTime.getTime());
          return diff < 60 * 1000; // Меньше 1 минуты
        });

        if (hasExisting) {
          // Событие уже существует, пропускаем
          continue;
        }

        // Вычисляем endTime
        const endTime = new Date(eventStartTime.getTime() + eventDurationMinutes * 60 * 1000);

        // Получаем цвет из activity.materials.color и переносим в event.materials.color
        const activityMaterials = activity.materials as any;
        const eventMaterials = activityMaterials?.color 
          ? { ...activityMaterials, color: activityMaterials.color }
          : (activityMaterials || {});

        // Создаем событие с eventStaff (тренерами из activity_assignments)
        const [newEvent] = await tx
          .insert(events)
          .values({
            organizationId: activity.organizationId,
            activityId: activity.id,
            locationId: activity.defaultLocationId,
            title: activity.name,
            startTime: eventStartTime,
            endTime: endTime,
            status: "scheduled",
            eventStaff: eventStaff.length > 0 ? eventStaff : undefined,
            materials: Object.keys(eventMaterials).length > 0 ? eventMaterials : undefined,
          })
          .returning();

        // Создаем attendance для студентов (напрямую привязанные + из групп)
        // ВАЖНО: проверяем на дубли, чтобы не создавать записи для студентов, которые уже есть
        if (allStudentIds.length > 0) {
          // Проверяем, что все studentIds - это действительно студенты
          const students = await tx
            .select({ id: organizationMembers.id })
            .from(organizationMembers)
            .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
            .where(
              and(
                inArray(organizationMembers.id, allStudentIds),
                eq(organizationMembers.organizationId, activity.organizationId),
                eq(organizationMembers.isActive, true),
                eq(roles.name, "Student")
              )
            );

          if (students.length > 0) {
            // Проверяем существующие записи attendance для этого события
            const existingAttendance = await tx
              .select({ studentId: attendance.studentId })
              .from(attendance)
              .where(eq(attendance.eventId, newEvent.id));

            const existingStudentIds = new Set(existingAttendance.map(a => a.studentId));

            // Создаем только для студентов, которых еще нет в attendance
            const studentsToInsert = students.filter(student => !existingStudentIds.has(student.id));

            if (studentsToInsert.length > 0) {
              await tx.insert(attendance).values(
                studentsToInsert.map(student => ({
                  eventId: newEvent.id,
                  studentId: student.id,
                  status: "booked" as const,
                }))
              );
            }
          }
        }

        createdCount++;
      }
    });

    return createdCount;
  } catch (error) {
    console.error(`[EventGenerator] Error generating events for activity ${activityId}:`, error);
    throw error;
  }
}

/**
 * Генерация событий для всех активных активностей с расписанием
 * @param horizonDate - Дата горизонта
 * @returns Общее количество созданных событий
 */
export async function generateEventsForAllActivities(
  horizonDate: Date
): Promise<number> {
  try {
    // Получаем все активные активности с расписанием
    const activeActivities = await db
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.isArchived, false)
        )
      );

    let totalCreated = 0;

    for (const activity of activeActivities) {
      const scheduleConfig = activity.scheduleConfig as ScheduleConfig | null;
      if (scheduleConfig?.rrule) {
        try {
          const count = await generateEventsForActivity(activity.id, horizonDate);
          totalCreated += count;
        } catch (error) {
          console.error(`[EventGenerator] Failed to generate events for activity ${activity.id}:`, error);
          // Продолжаем обработку других активностей
        }
      }
    }

    return totalCreated;
  } catch (error) {
    console.error("[EventGenerator] Error generating events for all activities:", error);
    throw error;
  }
}

/**
 * Синхронизация attendance для существующих событий активности
 * Обновляет список студентов в attendance для всех будущих событий активности
 * при изменении состава activity/cohort
 * 
 * @param activityId - ID активности
 * @returns Количество обновленных событий
 */
export async function syncAttendanceForActivityEvents(
  activityId: string
): Promise<number> {
  try {
    // 1. Получаем активность
    const [activity] = await db
      .select()
      .from(activities)
      .where(eq(activities.id, activityId))
      .limit(1);

    if (!activity) {
      throw new Error(`Activity ${activityId} not found`);
    }

    // 2. Получаем все будущие события для этой активности
    const now = new Date();
    const futureEvents = await db
      .select()
      .from(events)
      .where(
        and(
          eq(events.activityId, activityId),
          eq(events.status, "scheduled"),
          gte(events.startTime, now)
        )
      );

    if (futureEvents.length === 0) {
      return 0;
    }

    // 3. Получаем текущий список студентов из activity/cohort (та же логика, что в generateEventsForActivity)
    const directAssignments = await db
      .select({ 
        memberId: activityAssignments.memberId,
        roleName: roles.name,
      })
      .from(activityAssignments)
      .innerJoin(organizationMembers, eq(activityAssignments.memberId, organizationMembers.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(activityAssignments.activityId, activityId),
          isNotNull(activityAssignments.memberId),
          eq(organizationMembers.organizationId, activity.organizationId),
          eq(organizationMembers.isActive, true)
        )
      );

    // Разделяем на сотрудников и учеников по ролям
    const directTrainerIds: string[] = [];
    const directStudentIds: string[] = [];
    directAssignments.forEach(a => {
      if (a.memberId) {
        if (a.roleName === "Student") {
          directStudentIds.push(a.memberId);
        } else if (a.roleName === "Owner" || a.roleName === "Admin" || a.roleName === "Trainer") {
          directTrainerIds.push(a.memberId);
        }
      }
    });

    // Получаем студентов из когорт
    const cohortAssignments = await db
      .select({ participantGroupId: activityAssignments.participantGroupId })
      .from(activityAssignments)
      .where(
        and(
          eq(activityAssignments.activityId, activityId),
          isNotNull(activityAssignments.participantGroupId)
        )
      );

    const cohortIds = cohortAssignments
      .map(a => a.participantGroupId)
      .filter((id): id is string => id !== null);

    let studentIdsFromCohorts: string[] = [];
    const staffFromCohorts: string[] = [];
    
    // Получаем всех участников групп и разделяем на студентов и сотрудников
    if (cohortIds.length > 0) {
      const cohortMembers = await db
        .select({ 
          memberId: participantGroupMembers.memberId,
          roleName: roles.name,
        })
        .from(participantGroupMembers)
        .innerJoin(organizationMembers, eq(participantGroupMembers.memberId, organizationMembers.id))
        .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(
          and(
            inArray(participantGroupMembers.participantGroupId, cohortIds),
            eq(organizationMembers.organizationId, activity.organizationId),
            eq(organizationMembers.isActive, true)
          )
        );

      // Разделяем на студентов и сотрудников по ролям
      cohortMembers.forEach(m => {
        if (m.roleName === "Student") {
          studentIdsFromCohorts.push(m.memberId);
        } else if (m.roleName === "Owner" || m.roleName === "Admin" || m.roleName === "Trainer") {
          staffFromCohorts.push(m.memberId);
        }
      });
    }

    // Объединяем сотрудников: напрямую привязанные + из групп (без дублей)
    const allStaffIds = [...new Set([...directTrainerIds, ...staffFromCohorts])];
    
    // Объединяем учеников: напрямую привязанные + из групп (без дублей)
    const allStudentIds = [...new Set([...directStudentIds, ...studentIdsFromCohorts])];

    // 4. Обновляем attendance и eventStaff для каждого события
    let updatedCount = 0;

    await db.transaction(async (tx) => {
      for (const event of futureEvents) {
        // Получаем существующие записи attendance для этого события
        const existingAttendance = await tx
          .select({ 
            studentId: attendance.studentId,
            paymentId: attendance.paymentId,
          })
          .from(attendance)
          .where(eq(attendance.eventId, event.id));

        const existingStudentIds = new Set(existingAttendance.map(a => a.studentId));
        const targetStudentIds = new Set(allStudentIds);

        // Находим студентов для добавления (есть в activity/cohort, но нет в attendance)
        const studentsToAdd = allStudentIds.filter(id => !existingStudentIds.has(id));

        // Добавляем новых студентов
        if (studentsToAdd.length > 0) {
          // Проверяем, что все studentIds - это действительно студенты
          const students = await tx
            .select({ id: organizationMembers.id })
            .from(organizationMembers)
            .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
            .where(
              and(
                inArray(organizationMembers.id, studentsToAdd),
                eq(organizationMembers.organizationId, activity.organizationId),
                eq(organizationMembers.isActive, true),
                eq(roles.name, "Student")
              )
            );

          if (students.length > 0) {
            await tx.insert(attendance).values(
              students.map(student => ({
                eventId: event.id,
                studentId: student.id,
                status: "booked" as const,
              }))
            );
          }
        }

        // Находим студентов для удаления (есть в attendance, но нет в activity/cohort)
        // НО не удаляем тех, у кого есть paymentId
        const studentsToRemove = Array.from(existingStudentIds).filter(id => {
          if (!targetStudentIds.has(id)) {
            // Проверяем, есть ли paymentId
            const attendanceRecord = existingAttendance.find(a => a.studentId === id);
            return !attendanceRecord?.paymentId;
          }
          return false;
        });

        // Удаляем студентов, которых больше нет в activity/cohort
        if (studentsToRemove.length > 0) {
          await tx
            .delete(attendance)
            .where(
              and(
                eq(attendance.eventId, event.id),
                inArray(attendance.studentId, studentsToRemove)
              )
            );
        }

        // Синхронизируем eventStaff
        // Получаем текущий eventStaff
        const currentEventStaff = (event.eventStaff as Array<{
          memberId: string;
          role: string;
          isAutoAssigned?: boolean;
        }>) || [];

        // Сохраняем вручную назначенных сотрудников (где isAutoAssigned !== true)
        const manuallyAssignedStaff = currentEventStaff.filter(
          staff => staff.isAutoAssigned !== true
        );

        // Формируем новый eventStaff: вручную назначенные + автоматически назначенные из activity/cohort
        const autoAssignedStaff = allStaffIds.map(memberId => ({
          memberId,
          role: "head_coach" as const,
          isAutoAssigned: true,
        }));

        const newEventStaff = [...manuallyAssignedStaff, ...autoAssignedStaff];

        // Обновляем eventStaff в событии
        await tx
          .update(events)
          .set({ eventStaff: newEventStaff })
          .where(eq(events.id, event.id));

        updatedCount++;
      }
    });

    return updatedCount;
  } catch (error) {
    console.error(`[EventGenerator] Error syncing attendance for activity ${activityId}:`, error);
    throw error;
  }
}
