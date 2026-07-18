import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths, format } from "date-fns";
import { ru } from "date-fns/locale";
import { useAttendanceHistoryQuery, type AttendanceHistoryRecord } from "./use-attendance";
import { useEventsQuery } from "./use-events";
import { useActivitiesQuery } from "./use-activities";
import { useAuth } from "@/contexts/auth-context";
import { apiRequest } from "@/lib/queryClient";

export type StatisticsPeriod = "all" | "month" | "week";

export interface StudentStatistics {
  stats: {
    attendance: number; // %
    totalClasses: number;
    attendedClasses: number;
    missedClasses: number;
    currentLevel: string;
    progress: number; // %
    currentStreak: number; // дней подряд
  };
  monthlyAttendance: Array<{
    month: string;
    attendance: number;
    classes: number;
  }>;
  courseProgress: Array<{
    courseId: string;
    courseName: string;
    status: string;
    progress: number;
  }>;
  achievements: Array<{
    id: string;
    title: string;
    description: string;
    earned: boolean;
  }>;
}

/**
 * Получить диапазон дат для периода
 */
function getDateRange(period: StatisticsPeriod): { startDate: Date | null; endDate: Date | null } {
  const now = new Date();
  
  if (period === "week") {
    return {
      startDate: startOfWeek(now, { locale: ru }),
      endDate: endOfWeek(now, { locale: ru }),
    };
  }
  
  if (period === "month") {
    return {
      startDate: startOfMonth(now),
      endDate: endOfMonth(now),
    };
  }
  
  // "all" - без ограничений по датам
  return { startDate: null, endDate: null };
}

/**
 * Вычислить серию посещений (текущую)
 * Считает количество дней подряд с посещениями (status="present")
 */
function calculateCurrentStreak(records: AttendanceHistoryRecord[]): number {
  if (records.length === 0) return 0;
  
  // Группируем записи по датам и оставляем только посещения
  const datesWithAttendance = new Set<string>();
  records
    .filter(r => r.status === "present")
    .forEach(r => {
      const dateKey = format(new Date(r.event.startTime), "yyyy-MM-dd");
      datesWithAttendance.add(dateKey);
    });
  
  if (datesWithAttendance.size === 0) return 0;
  
  // Сортируем даты (от новых к старым)
  const sortedDates = Array.from(datesWithAttendance)
    .map(d => new Date(d))
    .sort((a, b) => b.getTime() - a.getTime());
  
  if (sortedDates.length === 0) return 0;
  
  // Считаем последовательные дни
  let streak = 1;
  let currentDate = sortedDates[0];
  
  for (let i = 1; i < sortedDates.length; i++) {
    const prevDate = sortedDates[i - 1];
    const daysDiff = Math.floor(
      (prevDate.getTime() - sortedDates[i].getTime()) / (1000 * 60 * 60 * 24)
    );
    
    // Если разница 1 день - продолжаем серию
    if (daysDiff === 1) {
      streak++;
      currentDate = sortedDates[i];
    } else {
      // Разрыв в серии
      break;
    }
  }
  
  return streak;
}

/**
 * Группировать посещаемость по месяцам
 */
function groupByMonth(records: AttendanceHistoryRecord[]): Array<{
  month: string;
  attendance: number;
  classes: number;
}> {
  const monthMap = new Map<string, { total: number; attended: number; date: Date }>();
  
  records.forEach(record => {
    const eventDate = new Date(record.event.startTime);
    const monthKey = format(eventDate, "MMMM yyyy", { locale: ru });
    
    const existing = monthMap.get(monthKey);
    if (existing) {
      existing.total++;
      if (record.status === "present") {
        existing.attended++;
      }
    } else {
      monthMap.set(monthKey, {
        total: 1,
        attended: record.status === "present" ? 1 : 0,
        date: new Date(eventDate.getFullYear(), eventDate.getMonth(), 1),
      });
    }
  });
  
  return Array.from(monthMap.entries())
    .map(([month, data]) => ({
      month,
      attendance: data.total > 0 ? Math.round((data.attended / data.total) * 100) : 0,
      classes: data.total,
      date: data.date,
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(-3) // Последние 3 месяца
    .map(({ date, ...rest }) => rest); // Убираем date из результата
}

/**
 * Вычислить достижения
 */
function calculateAchievements(records: AttendanceHistoryRecord[]): Array<{
  id: string;
  title: string;
  description: string;
  earned: boolean;
}> {
  const totalClasses = records.length;
  const attendedClasses = records.filter(r => r.status === "present").length;
  
  // Проверяем идеальную посещаемость за последний месяц
  const lastMonth = subMonths(new Date(), 1);
  const lastMonthRecords = records.filter(r => 
    new Date(r.event.startTime) >= lastMonth
  );
  const lastMonthAttendance = lastMonthRecords.length > 0
    ? lastMonthRecords.filter(r => r.status === "present").length / lastMonthRecords.length
    : 0;
  const perfectAttendance = lastMonthAttendance === 1 && lastMonthRecords.length > 0;
  
  // Проверяем серию посещений
  const currentStreak = calculateCurrentStreak(records);
  const weekStreak = currentStreak >= 7;
  
  return [
    {
      id: "1",
      title: "Идеальная посещаемость",
      description: "100% посещаемость в течение месяца",
      earned: perfectAttendance,
    },
    {
      id: "2",
      title: "Упорный ученик",
      description: "Посещено более 50 занятий",
      earned: attendedClasses >= 50,
    },
    {
      id: "3",
      title: "Неделя без пропусков",
      description: "7 дней подряд без пропусков",
      earned: weekStreak,
    },
    {
      id: "4",
      title: "Новичок",
      description: "Первое занятие пройдено",
      earned: totalClasses > 0,
    },
  ];
}

/**
 * Хук для получения статистики ученика
 */
export function useStudentStatisticsQuery(period: StatisticsPeriod = "all") {
  const { userProfile } = useAuth();
  const studentId = userProfile?.memberId;
  
  // Вычисляем диапазон дат
  const dateRange = useMemo(() => getDateRange(period), [period]);
  
  // Получаем историю посещаемости
  // Используем memberId текущего пользователя для фильтрации
  const { data: attendanceHistory, isLoading: attendanceLoading } = useAttendanceHistoryQuery({
    studentId: studentId || undefined,
    startDate: dateRange.startDate?.toISOString(),
    endDate: dateRange.endDate?.toISOString(),
  });
  
  // Получаем события для вычисления прогресса по курсам
  const { data: events = [], isLoading: eventsLoading } = useEventsQuery({
    start: dateRange.startDate?.toISOString(),
    end: dateRange.endDate?.toISOString(),
  });
  
  // Получаем активности для получения названий курсов
  const { data: activities = [], isLoading: activitiesLoading } = useActivitiesQuery();
  
  // Вычисляем статистику
  const statistics = useMemo((): StudentStatistics | null => {
    if (!attendanceHistory?.records) return null;
    
    const records = attendanceHistory.records;
    const total = records.length;
    const attended = records.filter(r => r.status === "present").length;
    const missed = records.filter(r => r.status === "absent" || r.status === "warned").length;
    const attendance = total > 0 ? Math.round((attended / total) * 100) : 0;
    const currentStreak = calculateCurrentStreak(records);
    
    // Прогресс вычисляем на основе посещаемости
    const progress = attendance;
    
    // Группируем по месяцам
    const monthlyAttendance = groupByMonth(records);
    
    // Создаём мапу активностей для быстрого поиска названий
    const activitiesMap = new Map(activities.map(a => [a.id, a.name]));
    
    // Прогресс по курсам (группируем по activityId)
    const courseProgressMap = new Map<string, { name: string; total: number; attended: number }>();
    
    records.forEach(record => {
      const activityId = record.event.activityId;
      if (!activityId) return; // Пропускаем события без активности
      
      const activityName = activitiesMap.get(activityId) || "Неизвестный курс";
      const existing = courseProgressMap.get(activityId) || { name: activityName, total: 0, attended: 0 };
      existing.total++;
      if (record.status === "present") {
        existing.attended++;
      }
      courseProgressMap.set(activityId, existing);
    });
    
    const courseProgress = Array.from(courseProgressMap.entries()).map(([courseId, data]) => ({
      courseId,
      courseName: data.name,
      status: data.attended === data.total && data.total > 0 ? "Завершено" : "В процессе",
      progress: data.total > 0 ? Math.round((data.attended / data.total) * 100) : 0,
    }));
    
    // Вычисляем достижения
    const achievements = calculateAchievements(records);
    
    return {
      stats: {
        attendance,
        totalClasses: total,
        attendedClasses: attended,
        missedClasses: missed,
        currentLevel: "Продвинутый", // TODO: получить из БД
        progress,
        currentStreak,
      },
      monthlyAttendance,
      courseProgress,
      achievements,
    };
  }, [attendanceHistory, events]);
  
  return {
    data: statistics,
    isLoading: attendanceLoading || eventsLoading || activitiesLoading,
  };
}
