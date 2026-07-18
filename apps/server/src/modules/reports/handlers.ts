import type { Context } from "hono";
import { ZodError } from "zod";
import { getDb } from "../../db/index.js";
import {
  attendance,
  events,
  organizationMembers,
  users,
  activities,
  activityAssignments,
  participantGroups,
  participantGroupMembers,
  payments,
  locations,
  roles,
  studentSubscriptions,
} from "@shared/schema";
import { eq, and, gte, lte, inArray, isNotNull, sql, count, sum, or, desc } from "drizzle-orm";
import { reportsQuerySchema, type ReportsQuery } from "./dto.js";
import { getMemberWithPermissions } from "../../lib/access-control.js";
import { applyEventScopeFilter } from "../../lib/scope-filtering.js";

const db = getDb();

/**
 * Вычислить диапазон дат на основе параметров запроса
 */
function getDateRange(query: ReportsQuery): { startDate: Date; endDate: Date } {
  const now = new Date();
  
  if (query.startDate && query.endDate) {
    return { startDate: query.startDate, endDate: query.endDate };
  }
  
  if (query.period === "year" || query.year) {
    const year = query.year || now.getFullYear();
    return {
      startDate: new Date(year, 0, 1),
      endDate: new Date(year, 11, 31, 23, 59, 59),
    };
  }
  
  // По умолчанию - текущий месяц
  const month = query.month || now.getMonth() + 1;
  const year = query.year || now.getFullYear();
  return {
    startDate: new Date(year, month - 1, 1),
    endDate: new Date(year, month, 0, 23, 59, 59),
  };
}

/**
 * GET /api/reports/attendance
 * Отчёт по посещаемости
 */
export async function getAttendanceReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.viewAttendanceReports) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
      activityId: c.req.query("activityId"),
      participantGroupId: c.req.query("participantGroupId"),
    });

    const { startDate, endDate } = getDateRange(query);

    // Получаем все события в периоде
    const conditions: any[] = [
      eq(events.organizationId, organizationId),
      gte(events.startTime, startDate),
      lte(events.startTime, endDate),
    ];

    if (query.activityId) {
      conditions.push(eq(events.activityId, query.activityId));
    }

    // Применяем фильтр по scope для тренеров
    const scopeFilter = await applyEventScopeFilter(member, "view");
    if (scopeFilter) {
      conditions.push(scopeFilter);
    }

    const periodEvents = await db
      .select({ id: events.id })
      .from(events)
      .where(and(...conditions));

    const eventIds = periodEvents.map(e => e.id);

    if (eventIds.length === 0) {
      return c.json({
        stats: {
          averageAttendance: 0,
          totalStudents: 0,
          totalMissed: 0,
          perfectAttendance: 0,
        },
        report: [],
      });
    }

    // Получаем посещаемость
    const attendanceData = await db
      .select({
        studentId: attendance.studentId,
        status: attendance.status,
        eventId: attendance.eventId,
      })
      .from(attendance)
      .where(inArray(attendance.eventId, eventIds));

    // Получаем информацию о студентах
    let studentIds = [...new Set(attendanceData.map(a => a.studentId))];
    
    if (query.participantGroupId) {
      // Фильтруем студентов по группе
      const groupMembers = await db
        .select({ memberId: participantGroupMembers.memberId })
        .from(participantGroupMembers)
        .where(eq(participantGroupMembers.participantGroupId, query.participantGroupId));
      
      const groupMemberIds = new Set(groupMembers.map(m => m.memberId));
      studentIds = studentIds.filter(id => groupMemberIds.has(id));
    }

    if (studentIds.length === 0) {
      return c.json({
        stats: {
          averageAttendance: 0,
          totalStudents: 0,
          totalMissed: 0,
          perfectAttendance: 0,
        },
        report: [],
      });
    }

    const students = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(
        eq(organizationMembers.organizationId, organizationId),
        inArray(organizationMembers.id, studentIds)
      ));

    // Получаем группы студентов
    const groupMemberships = await db
      .select({
        memberId: participantGroupMembers.memberId,
        groupName: participantGroups.name,
      })
      .from(participantGroupMembers)
      .innerJoin(participantGroups, eq(participantGroupMembers.participantGroupId, participantGroups.id))
      .where(inArray(participantGroupMembers.memberId, studentIds));

    const studentGroups = new Map<string, string>();
    groupMemberships.forEach(gm => {
      if (!studentGroups.has(gm.memberId)) {
        studentGroups.set(gm.memberId, gm.groupName);
      }
    });

    // Агрегируем данные по студентам
    const studentStats = new Map<string, { attended: number; missed: number; total: number }>();

    for (const studentId of studentIds) {
      const studentAttendance = attendanceData.filter(a => a.studentId === studentId);
      const attended = studentAttendance.filter(a => a.status === "present").length;
      const missed = studentAttendance.filter(a => a.status === "absent" || a.status === "warned").length;
      const total = studentAttendance.length;

      studentStats.set(studentId, { attended, missed, total });
    }

    // Формируем отчёт
    const report = students.map(student => {
      const stats = studentStats.get(student.id) || { attended: 0, missed: 0, total: 0 };
      const attendancePercent = stats.total > 0 ? Math.round((stats.attended / stats.total) * 100) : 0;

      return {
        id: student.id,
        student: student.fullName,
        group: studentGroups.get(student.id) || "-",
        attended: stats.attended,
        missed: stats.missed,
        attendance: `${attendancePercent}%`,
        missedReason: "-", // Пока нет поля для причин пропусков
      };
    });

    // Вычисляем статистику
    const totalStudents = report.length;
    const totalMissed = report.reduce((sum, r) => sum + r.missed, 0);
    const perfectAttendance = report.filter(r => r.missed === 0).length;
    const averageAttendance = report.length > 0
      ? Math.round(report.reduce((sum, r) => sum + parseInt(r.attendance), 0) / report.length)
      : 0;

    return c.json({
      stats: {
        averageAttendance: `${averageAttendance}%`,
        totalStudents,
        totalMissed,
        perfectAttendance,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getAttendanceReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по посещаемости" }, 500);
  }
}

/**
 * GET /api/reports/events
 * Отчёт по мероприятиям
 */
export async function getEventsReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.view) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
    });

    const { startDate, endDate } = getDateRange(query);

    const conditions: any[] = [
      eq(events.organizationId, organizationId),
      gte(events.startTime, startDate),
      lte(events.startTime, endDate),
    ];

    const scopeFilter = await applyEventScopeFilter(member, "view");
    if (scopeFilter) {
      conditions.push(scopeFilter);
    }

    const periodEvents = await db
      .select({
        id: events.id,
        title: events.title,
        startTime: events.startTime,
        endTime: events.endTime,
      })
      .from(events)
      .where(and(...conditions))
      .orderBy(desc(events.startTime));

    const eventIds = periodEvents.map(e => e.id);

    // Получаем количество участников для каждого события
    const attendanceCounts = await db
      .select({
        eventId: attendance.eventId,
        count: sql<number>`count(*)`,
      })
      .from(attendance)
      .where(inArray(attendance.eventId, eventIds))
      .groupBy(attendance.eventId);

    const attendanceMap = new Map(attendanceCounts.map(a => [a.eventId, Number(a.count)]));

    // Получаем затраты из платежей
    const eventPayments = await db
      .select({
        eventId: payments.eventId,
        amount: sum(payments.amountFinal),
      })
      .from(payments)
      .where(and(
        inArray(payments.eventId, eventIds),
        eq(payments.direction, "expense")
      ))
      .groupBy(payments.eventId);

    const costsMap = new Map(eventPayments.map(p => [p.eventId, Number(p.amount || 0)]));

    // Получаем количество групп для каждого события
    const eventGroups = await db
      .select({
        eventId: events.id,
        activityId: events.activityId,
      })
      .from(events)
      .where(inArray(events.id, eventIds));

    const groupCounts = new Map<string, number>();
    for (const event of eventGroups) {
      if (event.activityId) {
        const assignments = await db
          .select({ count: sql<number>`count(distinct ${participantGroups.id})` })
          .from(activityAssignments)
          .innerJoin(participantGroups, eq(activityAssignments.participantGroupId, participantGroups.id))
          .where(eq(activityAssignments.activityId, event.activityId));
        
        groupCounts.set(event.eventId, Number(assignments[0]?.count || 0));
      } else {
        groupCounts.set(event.eventId, 0);
      }
    }

    // Формируем отчёт
    const report = periodEvents.map(event => {
      const participants = attendanceMap.get(event.id) || 0;
      const groups = groupCounts.get(event.id) || 0;
      const costs = costsMap.get(event.id) || 0;

      return {
        id: event.id,
        event: event.title,
        date: new Date(event.startTime).toLocaleDateString("ru-RU"),
        participants,
        groups,
        costs: `₽ ${costs.toLocaleString("ru-RU")}`,
        results: "-", // Пока нет поля для результатов
      };
    });

    // Статистика
    const totalEvents = report.length;
    const totalParticipants = report.reduce((sum, r) => sum + r.participants, 0);
    const totalCosts = report.reduce((sum, r) => {
      const cost = parseInt(r.costs.replace(/[^\d]/g, "")) || 0;
      return sum + cost;
    }, 0);
    const totalPrizes = 0; // Пока нет данных

    return c.json({
      stats: {
        totalEvents,
        totalParticipants,
        totalCosts: `₽ ${totalCosts.toLocaleString("ru-RU")}`,
        totalPrizes,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getEventsReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по мероприятиям" }, 500);
  }
}

/**
 * GET /api/reports/locations
 * Отчёт по локациям
 */
export async function getLocationsReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.view) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
      locationId: c.req.query("locationId"),
    });

    const { startDate, endDate } = getDateRange(query);

    // Получаем все локации
    const conditions: any[] = [eq(locations.organizationId, organizationId)];
    if (query.locationId) {
      conditions.push(eq(locations.id, query.locationId));
    }

    const orgLocations = await db
      .select({
        id: locations.id,
        name: locations.name,
      })
      .from(locations)
      .where(and(...conditions));

    // Получаем события в периоде для каждой локации
    const locationEvents = await db
      .select({
        locationId: events.locationId,
        id: events.id,
      })
      .from(events)
      .where(and(
        eq(events.organizationId, organizationId),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate),
        inArray(events.locationId, orgLocations.map(l => l.id))
      ));

    // Получаем доходы и расходы по локациям
    const locationPayments = await db
      .select({
        locationId: events.locationId,
        direction: payments.direction,
        amount: sum(payments.amountFinal),
      })
      .from(payments)
      .innerJoin(events, eq(payments.eventId, events.id))
      .where(and(
        inArray(events.locationId, orgLocations.map(l => l.id)),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate)
      ))
      .groupBy(events.locationId, payments.direction);

    const revenueMap = new Map<string, number>();
    const costsMap = new Map<string, number>();

    locationPayments.forEach(p => {
      const amount = Number(p.amount || 0);
      if (p.direction === "income") {
        revenueMap.set(p.locationId, (revenueMap.get(p.locationId) || 0) + amount);
      } else {
        costsMap.set(p.locationId, (costsMap.get(p.locationId) || 0) + amount);
      }
    });

    // Вычисляем загруженность (количество событий)
    const eventsByLocation = new Map<string, number>();
    locationEvents.forEach(e => {
      eventsByLocation.set(e.locationId, (eventsByLocation.get(e.locationId) || 0) + 1);
    });

    // Формируем отчёт
    const report = orgLocations.map(location => {
      const locationEventCount = eventsByLocation.get(location.id) || 0;
      // Предполагаем, что максимальная загруженность - 100 событий в месяц
      const utilization = Math.min(100, Math.round((locationEventCount / 100) * 100));
      const revenue = revenueMap.get(location.id) || 0;
      const costs = costsMap.get(location.id) || 0;
      const profit = revenue - costs;
      const roi = costs > 0 ? Math.round((profit / costs) * 100) : 0;

      return {
        id: location.id,
        location: location.name,
        utilization,
        revenue: `₽ ${revenue.toLocaleString("ru-RU")}`,
        costs: `₽ ${costs.toLocaleString("ru-RU")}`,
        profit: `₽ ${profit.toLocaleString("ru-RU")}`,
        roi: `${roi}%`,
      };
    });

    // Статистика
    const avgUtilization = report.length > 0
      ? Math.round(report.reduce((sum, r) => sum + r.utilization, 0) / report.length)
      : 0;
    const totalRevenue = report.reduce((sum, r) => {
      const rev = parseInt(r.revenue.replace(/[^\d]/g, "")) || 0;
      return sum + rev;
    }, 0);
    const totalProfit = report.reduce((sum, r) => {
      const prof = parseInt(r.profit.replace(/[^\d]/g, "")) || 0;
      return sum + prof;
    }, 0);
    const avgROI = report.length > 0
      ? Math.round(report.reduce((sum, r) => sum + parseInt(r.roi), 0) / report.length)
      : 0;

    return c.json({
      stats: {
        averageUtilization: `${avgUtilization}%`,
        totalRevenue: `₽ ${totalRevenue.toLocaleString("ru-RU")}`,
        totalProfit: `₽ ${totalProfit.toLocaleString("ru-RU")}`,
        averageROI: `${avgROI}%`,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getLocationsReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по локациям" }, 500);
  }
}

/**
 * GET /api/reports/trainers
 * Отчёт по тренерам
 */
export async function getTrainersReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.viewStaffReports) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
      trainerId: c.req.query("trainerId"),
    });

    const { startDate, endDate } = getDateRange(query);

    // Получаем тренеров (staff members)
    const trainerRole = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(
        eq(roles.organizationId, organizationId),
        eq(roles.name, "Trainer")
      ))
      .limit(1);

    if (trainerRole.length === 0) {
      return c.json({
        stats: {
          averageUtilization: "0%",
          totalGroups: 0,
          totalStudents: 0,
          totalIndividual: 0,
        },
        report: [],
      });
    }

    const conditions: any[] = [
      eq(organizationMembers.organizationId, organizationId),
      eq(organizationMembers.roleId, trainerRole[0].id),
    ];

    if (query.trainerId) {
      conditions.push(eq(organizationMembers.id, query.trainerId));
    }

    const trainers = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(...conditions));

    const trainerIds = trainers.map(t => t.id);

    // Получаем события с тренерами из eventStaff
    const eventsWithStaff = await db
      .select({
        id: events.id,
        eventStaff: events.eventStaff,
        activityId: events.activityId,
      })
      .from(events)
      .where(and(
        eq(events.organizationId, organizationId),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate)
      ));

    // Извлекаем тренеров из eventStaff
    const trainerEvents: Array<{ eventId: string; trainerId: string }> = [];
    eventsWithStaff.forEach(event => {
      if (event.eventStaff && Array.isArray(event.eventStaff)) {
        event.eventStaff.forEach((staff: any) => {
          if (staff.memberId && trainerIds.includes(staff.memberId)) {
            trainerEvents.push({ eventId: event.id, trainerId: staff.memberId });
          }
        });
      }
    });

    // Также получаем события через activity_assignments
    const activityTrainerEvents = await db
      .select({
        eventId: events.id,
        trainerId: activityAssignments.memberId,
      })
      .from(events)
      .innerJoin(activityAssignments, eq(events.activityId, activityAssignments.activityId))
      .where(and(
        eq(events.organizationId, organizationId),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate),
        isNotNull(activityAssignments.memberId),
        inArray(activityAssignments.memberId, trainerIds)
      ));

    // Агрегируем данные по тренерам
    const trainerStats = new Map<string, {
      events: number;
      groups: Set<string>;
      students: Set<string>;
      revenue: number;
      individual: number;
    }>();

    trainers.forEach(t => {
      trainerStats.set(t.id, {
        events: 0,
        groups: new Set(),
        students: new Set(),
        revenue: 0,
        individual: 0,
      });
    });

    // Подсчитываем события
    [...trainerEvents, ...activityTrainerEvents].forEach(e => {
      const stats = trainerStats.get(e.trainerId);
      if (stats) {
        stats.events++;
      }
    });

    // Получаем группы и студентов для каждого тренера
    for (const trainerId of trainerIds) {
      const assignments = await db
        .select({
          activityId: activityAssignments.activityId,
          participantGroupId: activityAssignments.participantGroupId,
        })
        .from(activityAssignments)
        .where(eq(activityAssignments.memberId, trainerId));

      const stats = trainerStats.get(trainerId);
      if (stats) {
        assignments.forEach(a => {
          if (a.participantGroupId) {
            stats.groups.add(a.participantGroupId);
          }
        });

        // Получаем студентов из групп
        if (stats.groups.size > 0) {
          const groupMembers = await db
            .select({ memberId: participantGroupMembers.memberId })
            .from(participantGroupMembers)
            .where(inArray(participantGroupMembers.participantGroupId, Array.from(stats.groups)));

          groupMembers.forEach(gm => stats.students.add(gm.memberId));
        }
      }
    }

    // Получаем доходы от тренеров
    const trainerPayments = await db
      .select({
        trainerId: payments.memberRecipientId,
        amount: sum(payments.amountFinal),
      })
      .from(payments)
      .innerJoin(events, eq(payments.eventId, events.id))
      .where(and(
        eq(payments.organizationId, organizationId),
        eq(payments.direction, "income"),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate),
        isNotNull(payments.memberRecipientId),
        inArray(payments.memberRecipientId, trainerIds)
      ))
      .groupBy(payments.memberRecipientId);

    trainerPayments.forEach(p => {
      const stats = trainerStats.get(p.trainerId!);
      if (stats) {
        stats.revenue = Number(p.amount || 0);
      }
    });

    // Формируем отчёт
    const report = trainers.map(trainer => {
      const stats = trainerStats.get(trainer.id)!;
      const utilization = stats.events > 0 ? Math.min(100, Math.round((stats.events / 30) * 100)) : 0; // Предполагаем 30 событий = 100%

      return {
        id: trainer.id,
        trainer: trainer.fullName,
        utilization,
        groups: stats.groups.size,
        students: stats.students.size,
        revenue: `₽ ${stats.revenue.toLocaleString("ru-RU")}`,
        individual: stats.individual,
      };
    });

    // Статистика
    const avgUtilization = report.length > 0
      ? Math.round(report.reduce((sum, r) => sum + r.utilization, 0) / report.length)
      : 0;
    const totalGroups = new Set(report.flatMap(r => Array(r.groups))).size;
    const totalStudents = new Set(report.flatMap(r => Array(r.students))).size;
    const totalIndividual = report.reduce((sum, r) => sum + r.individual, 0);

    return c.json({
      stats: {
        averageUtilization: `${avgUtilization}%`,
        totalGroups,
        totalStudents,
        totalIndividual,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getTrainersReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по тренерам" }, 500);
  }
}

/**
 * GET /api/reports/groups
 * Отчёт по группам
 */
export async function getGroupsReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.viewStudentReports) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
      participantGroupId: c.req.query("participantGroupId"),
    });

    const { startDate, endDate } = getDateRange(query);

    // Получаем группы
    const conditions: any[] = [eq(participantGroups.organizationId, organizationId)];
    if (query.participantGroupId) {
      conditions.push(eq(participantGroups.id, query.participantGroupId));
    }

    const groups = await db
      .select({
        id: participantGroups.id,
        name: participantGroups.name,
        capacity: participantGroups.capacity,
      })
      .from(participantGroups)
      .where(and(...conditions));

    const groupIds = groups.map(g => g.id);

    // Получаем количество участников в каждой группе
    const groupMembersCount = await db
      .select({
        participantGroupId: participantGroupMembers.participantGroupId,
        count: sql<number>`count(*)`,
      })
      .from(participantGroupMembers)
      .where(inArray(participantGroupMembers.participantGroupId, groupIds))
      .groupBy(participantGroupMembers.participantGroupId);

    const membersCountMap = new Map(groupMembersCount.map(g => [g.participantGroupId, Number(g.count)]));

    // Получаем доходы от групп через активности
    const groupActivities = await db
      .select({
        participantGroupId: activityAssignments.participantGroupId,
        activityId: activityAssignments.activityId,
      })
      .from(activityAssignments)
      .where(and(
        inArray(activityAssignments.participantGroupId, groupIds),
        isNotNull(activityAssignments.participantGroupId)
      ));

    const activityIds = [...new Set(groupActivities.map(ga => ga.activityId).filter(Boolean))];

    const groupPayments = await db
      .select({
        activityId: events.activityId,
        amount: sum(payments.amountFinal),
      })
      .from(payments)
      .innerJoin(events, eq(payments.eventId, events.id))
      .where(and(
        eq(payments.organizationId, organizationId),
        eq(payments.direction, "income"),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate),
        inArray(events.activityId, activityIds)
      ))
      .groupBy(events.activityId);

    const activityRevenueMap = new Map(groupPayments.map(p => [p.activityId, Number(p.amount || 0)]));

    // Получаем количество мероприятий
    const groupEventsCount = await db
      .select({
        activityId: events.activityId,
        count: sql<number>`count(*)`,
      })
      .from(events)
      .where(and(
        eq(events.organizationId, organizationId),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate),
        inArray(events.activityId, activityIds)
      ))
      .groupBy(events.activityId);

    const eventsCountMap = new Map(groupEventsCount.map(e => [e.activityId, Number(e.count)]));

    // Формируем отчёт
    const report = groups.map(group => {
      const students = membersCountMap.get(group.id) || 0;
      const capacity = group.capacity || 0;
      
      // Находим активность для группы
      const groupActivity = groupActivities.find(ga => ga.participantGroupId === group.id);
      const revenue = groupActivity?.activityId
        ? (activityRevenueMap.get(groupActivity.activityId) || 0)
        : 0;
      const eventsCount = groupActivity?.activityId
        ? (eventsCountMap.get(groupActivity.activityId) || 0)
        : 0;

      return {
        id: group.id,
        group: group.name,
        capacity,
        students,
        revenue: `₽ ${revenue.toLocaleString("ru-RU")}`,
        events: eventsCount,
        levels: "-", // Пока нет данных об уровнях
      };
    });

    // Статистика
    const totalGroups = report.length;
    const avgCapacity = report.length > 0
      ? Math.round(report.reduce((sum, r) => {
          const capacity = r.capacity || 0;
          const students = r.students || 0;
          return sum + (capacity > 0 ? (students / capacity) * 100 : 0);
        }, 0) / report.length)
      : 0;
    const totalRevenue = report.reduce((sum, r) => {
      const rev = parseInt(r.revenue.replace(/[^\d]/g, "")) || 0;
      return sum + rev;
    }, 0);
    const totalEvents = report.reduce((sum, r) => sum + r.events, 0);

    return c.json({
      stats: {
        totalGroups,
        averageCapacity: `${avgCapacity}%`,
        totalRevenue: `₽ ${totalRevenue.toLocaleString("ru-RU")}`,
        totalEvents,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getGroupsReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по группам" }, 500);
  }
}

/**
 * GET /api/reports/payments
 * Отчёт по оплатам
 */
export async function getPaymentsReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.viewFinancialReports) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
    });

    const { startDate, endDate } = getDateRange(query);

    // Получаем всех студентов
    const studentRole = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(
        eq(roles.organizationId, organizationId),
        eq(roles.name, "Student")
      ))
      .limit(1);

    if (studentRole.length === 0) {
      return c.json({
        stats: {
          paid: 0,
          debts: 0,
          contracts: 0,
          expiredCerts: 0,
        },
        report: [],
      });
    }

    const students = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.roleId, studentRole[0].id)
      ));

    const studentIds = students.map(s => s.id);

    // Получаем платежи за период со связью со студентами
    const studentPayments = await db
      .select({
        studentId: organizationMembers.id,
        amount: payments.amountFinal,
        status: payments.status,
      })
      .from(payments)
      .innerJoin(organizationMembers, eq(payments.userPayerId, organizationMembers.userId))
      .where(and(
        eq(payments.organizationId, organizationId),
        eq(payments.direction, "income"),
        inArray(organizationMembers.id, studentIds),
        gte(payments.createdAt, startDate),
        lte(payments.createdAt, endDate)
      ));

    // Группируем платежи по студентам
    const paymentStatusMap = new Map<string, { paid: boolean; amount: number }>();
    
    studentPayments.forEach(p => {
      const existing = paymentStatusMap.get(p.studentId) || { paid: false, amount: 0 };
      if (p.status === "completed") {
        existing.paid = true;
        existing.amount += Number(p.amount || 0);
      }
      paymentStatusMap.set(p.studentId, existing);
    });

    // Формируем отчёт
    const report = students.map(student => {
      const payment = paymentStatusMap.get(student.id);
      const hasPayment = payment?.paid || false;

      return {
        id: student.id,
        student: student.fullName,
        paymentStatus: hasPayment ? "Оплачено" : "Задолженность",
        contract: "-", // Пока нет данных
        medCert: "-", // Пока нет данных
        certExpiry: "-", // Пока нет данных
      };
    });

    // Статистика
    const paid = report.filter(r => r.paymentStatus === "Оплачено").length;
    const debts = report.filter(r => r.paymentStatus === "Задолженность").length;
    const contracts = 0; // Пока нет данных
    const expiredCerts = 0; // Пока нет данных

    return c.json({
      stats: {
        paid,
        debts,
        contracts,
        expiredCerts,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getPaymentsReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по оплатам" }, 500);
  }
}

/**
 * GET /api/reports/athletes
 * Отчёт по спортсменам
 */
export async function getAthletesReportHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const member = await getMemberWithPermissions(memberId);
    if (!member || !member.effectivePermissions?.reports?.viewStudentReports) {
      return c.json({ error: "Нет доступа к отчётам" }, 403);
    }

    const query = reportsQuerySchema.parse({
      period: c.req.query("period"),
      startDate: c.req.query("startDate"),
      endDate: c.req.query("endDate"),
      month: c.req.query("month"),
      year: c.req.query("year"),
    });

    const { startDate, endDate } = getDateRange(query);

    // Получаем студентов
    const studentRole = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(
        eq(roles.organizationId, organizationId),
        eq(roles.name, "Student")
      ))
      .limit(1);

    if (studentRole.length === 0) {
      return c.json({
        stats: {
          totalAthletes: 0,
          totalExams: 0,
          totalCompetitions: 0,
          totalWins: 0,
        },
        report: [],
      });
    }

    const students = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.roleId, studentRole[0].id)
      ));

    const studentIds = students.map(s => s.id);

    // Получаем посещаемость для подсчёта тренировок
    const studentAttendance = await db
      .select({
        studentId: attendance.studentId,
        count: sql<number>`count(*)`,
      })
      .from(attendance)
      .innerJoin(events, eq(attendance.eventId, events.id))
      .where(and(
        inArray(attendance.studentId, studentIds),
        eq(attendance.status, "present"),
        gte(events.startTime, startDate),
        lte(events.startTime, endDate)
      ))
      .groupBy(attendance.studentId);

    const trainingCountMap = new Map(studentAttendance.map(a => [a.studentId, Number(a.count)]));

    // Формируем отчёт
    const report = students.map(student => {
      const training = trainingCountMap.get(student.id) || 0;

      return {
        id: student.id,
        athlete: student.fullName,
        level: "-", // Пока нет данных
        exams: 0, // Пока нет данных
        competitions: 0, // Пока нет данных
        wins: 0, // Пока нет данных
        training,
        progress: training > 50 ? "Отлично" : training > 30 ? "Хорошо" : "Удовлетворительно",
      };
    });

    // Статистика
    const totalAthletes = report.length;
    const totalExams = 0; // Пока нет данных
    const totalCompetitions = 0; // Пока нет данных
    const totalWins = 0; // Пока нет данных

    return c.json({
      stats: {
        totalAthletes,
        totalExams,
        totalCompetitions,
        totalWins,
      },
      report,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[Reports] Ошибка валидации:", error.errors);
      return c.json({ error: "Некорректные параметры запроса", details: error.errors }, 400);
    }
    console.error("[Reports] Error in getAthletesReportHandler:", error);
    return c.json({ error: "Ошибка при получении отчёта по спортсменам" }, 500);
  }
}
