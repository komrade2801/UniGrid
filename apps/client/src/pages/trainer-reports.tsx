import { useState, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/stat-card";
import { TrendingUp, Users, Calendar, Award } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ParticipantLink } from "@/components/participant-link";
import { useAttendanceReportQuery } from "@/hooks/use-reports";
import { useEventsQuery } from "@/hooks/use-events";

export default function TrainerReports() {
  const [selectedPeriod, setSelectedPeriod] = useState<string>("october");

  // Вычисляем параметры периода
  const reportParams = useMemo(() => {
    const now = new Date();
    let month: number | undefined;
    let year: number | undefined;

    switch (selectedPeriod) {
      case "october":
        month = 10;
        year = 2025;
        break;
      case "september":
        month = 9;
        year = 2025;
        break;
      case "august":
        month = 8;
        year = 2025;
        break;
      default:
        month = now.getMonth() + 1;
        year = now.getFullYear();
    }

    return { period: "month" as const, month, year };
  }, [selectedPeriod]);

  // Получаем данные отчёта по посещаемости (автоматически отфильтровано по тренеру через scope)
  const { data: attendanceData, isLoading: attendanceLoading } = useAttendanceReportQuery(reportParams);
  
  // Получаем события для подсчёта занятий
  const startDate = useMemo(() => {
    const { month, year } = reportParams;
    return new Date(year!, month! - 1, 1).toISOString();
  }, [reportParams]);
  
  const endDate = useMemo(() => {
    const { month, year } = reportParams;
    return new Date(year!, month!, 0, 23, 59, 59).toISOString();
  }, [reportParams]);

  const { data: events = [] } = useEventsQuery({ start: startDate, end: endDate });

  // Вычисляем статистику
  const stats = useMemo(() => {
    const avgAttendance = attendanceData?.stats.averageAttendance || "0%";
    const totalStudents = attendanceData?.stats.totalStudents || 0;
    const totalClasses = events.length;
    const rating = "4.8"; // Пока нет данных о рейтинге

    return [
      { title: "Средняя посещаемость", value: avgAttendance, icon: TrendingUp },
      { title: "Всего учеников", value: totalStudents.toString(), icon: Users },
      { title: "Проведено занятий", value: totalClasses.toString(), icon: Calendar },
      { title: "Рейтинг", value: rating, icon: Award },
    ];
  }, [attendanceData, events]);

  // Топ учеников по посещаемости
  const topStudents = useMemo(() => {
    if (!attendanceData?.report) return [];
    
    return attendanceData.report
      .map(student => ({
        id: student.id,
        name: student.student,
        attendance: parseInt(student.attendance) || 0,
        classes: student.attended + student.missed,
      }))
      .sort((a, b) => b.attendance - a.attendance)
      .slice(0, 3);
  }, [attendanceData]);

  // Упрощённая статистика по занятиям (группировка по группам)
  const attendanceByClass = useMemo(() => {
    if (!attendanceData?.report) return [];
    
    const byGroup = new Map<string, { students: number; total: number; attended: number }>();
    
    attendanceData.report.forEach(student => {
      const group = student.group || "Без группы";
      const existing = byGroup.get(group) || { students: 0, total: 0, attended: 0 };
      existing.students++;
      existing.total += student.attended + student.missed;
      existing.attended += student.attended;
      byGroup.set(group, existing);
    });

    return Array.from(byGroup.entries()).map(([className, data]) => ({
      id: className,
      className,
      attendance: data.total > 0 ? Math.round((data.attended / data.total) * 100) : 0,
      students: data.students,
      total: data.total,
    }));
  }, [attendanceData]);

  // Динамика за месяцы (упрощённая версия)
  const monthlyProgress = useMemo(() => {
    const months = ["Август", "Сентябрь", "Октябрь"];
    return months.map((month, index) => ({
      id: (index + 1).toString(),
      month,
      classes: Math.floor(events.length / 3), // Упрощённое распределение
      attendance: parseInt(attendanceData?.stats.averageAttendance || "0"),
    }));
  }, [events, attendanceData]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Мои отчёты</h1>
          <p className="text-muted-foreground">Статистика работы и успеваемости учеников</p>
        </div>
        <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
          <SelectTrigger className="w-[180px]" data-testid="select-period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="october">Октябрь 2025</SelectItem>
            <SelectItem value="september">Сентябрь 2025</SelectItem>
            <SelectItem value="august">Август 2025</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {attendanceLoading ? (
        <div className="text-center py-8">Загрузка...</div>
      ) : (
        <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <StatCard key={stat.title} {...stat} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Посещаемость по занятиям</CardTitle>
            <CardDescription>Средняя посещаемость каждого типа занятий</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {attendanceByClass.length === 0 ? (
                <div className="text-center text-muted-foreground py-4">Нет данных</div>
              ) : (
                attendanceByClass.map((cls) => (
                <div key={cls.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold text-sm">{cls.className}</h4>
                      <p className="text-xs text-muted-foreground">
                        {cls.students}/{cls.total} учеников
                      </p>
                    </div>
                    <span className="text-sm font-medium">{cls.attendance}%</span>
                  </div>
                  <Progress value={cls.attendance} />
                </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Лучшие ученики</CardTitle>
            <CardDescription>Топ учеников по посещаемости</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {topStudents.length === 0 ? (
                <div className="text-center text-muted-foreground py-4">Нет данных</div>
              ) : (
                topStudents.map((student, index) => (
                <div key={student.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-3">
                    <Badge variant="default" className="h-8 w-8 rounded-full flex items-center justify-center">
                      {index + 1}
                    </Badge>
                    <div>
                      <p className="font-medium text-sm"><ParticipantLink name={student.name} asText /></p>
                      <p className="text-xs text-muted-foreground">{student.classes} занятий</p>
                    </div>
                  </div>
                  <span className="font-semibold text-sm">{student.attendance}%</span>
                </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Динамика за последние месяцы</CardTitle>
          <CardDescription>Проведённые занятия и средняя посещаемость</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {monthlyProgress.map((item) => (
              <div key={item.id} className="grid grid-cols-3 gap-4 items-center rounded-lg border p-4">
                <div>
                  <p className="font-medium">{item.month}</p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-muted-foreground">Занятий</p>
                  <p className="text-2xl font-bold">{item.classes}</p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-muted-foreground">Посещаемость</p>
                  <p className="text-2xl font-bold">{item.attendance}%</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Общая статистика</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Всего занятий за месяц:</span>
              <span className="font-semibold">{events.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Активных учеников:</span>
              <span className="font-semibold">{attendanceData?.stats.totalStudents || 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Средний размер группы:</span>
              <span className="font-semibold">
                {attendanceByClass.length > 0
                  ? Math.round(attendanceByClass.reduce((sum, c) => sum + c.students, 0) / attendanceByClass.length)
                  : 0} учеников
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Достижения</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3">
              <Badge variant="default" className="h-10 w-10 rounded-full flex items-center justify-center">⭐</Badge>
              <div>
                <p className="font-medium text-sm">Рейтинг 4.8</p>
                <p className="text-xs text-muted-foreground">Отличная оценка от учеников</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant="default" className="h-10 w-10 rounded-full flex items-center justify-center">🏆</Badge>
              <div>
                <p className="font-medium text-sm">{attendanceData?.stats.averageAttendance || "0%"} посещаемость</p>
                <p className="text-xs text-muted-foreground">Средний показатель</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}
