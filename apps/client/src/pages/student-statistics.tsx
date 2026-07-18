import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/stat-card";
import { TrendingUp, Calendar, Award, Target } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStudentStatisticsQuery, type StatisticsPeriod } from "@/hooks/use-statistics";

export default function StudentStatistics() {
  const [selectedPeriod, setSelectedPeriod] = useState<StatisticsPeriod>("all");
  
  const { data: statistics, isLoading } = useStudentStatisticsQuery(selectedPeriod);
  
  // Вычисляем основные метрики для StatCard
  const stats = statistics ? [
    { 
      title: "Посещаемость", 
      value: `${statistics.stats.attendance}%`, 
      icon: TrendingUp,
      trend: statistics.monthlyAttendance.length >= 2 ? {
        value: statistics.monthlyAttendance[statistics.monthlyAttendance.length - 1].attendance > 
               statistics.monthlyAttendance[statistics.monthlyAttendance.length - 2].attendance
          ? `+${statistics.monthlyAttendance[statistics.monthlyAttendance.length - 1].attendance - 
               statistics.monthlyAttendance[statistics.monthlyAttendance.length - 2].attendance}% за месяц`
          : `${statistics.monthlyAttendance[statistics.monthlyAttendance.length - 1].attendance - 
               statistics.monthlyAttendance[statistics.monthlyAttendance.length - 2].attendance}% за месяц`,
        isPositive: statistics.monthlyAttendance[statistics.monthlyAttendance.length - 1].attendance > 
                    statistics.monthlyAttendance[statistics.monthlyAttendance.length - 2].attendance,
      } : undefined,
    },
    { title: "Посещено занятий", value: statistics.stats.attendedClasses.toString(), icon: Calendar },
    { title: "Текущий уровень", value: statistics.stats.currentLevel, icon: Award },
    { title: "Прогресс", value: `${statistics.stats.progress}%`, icon: Target },
  ] : [
    { title: "Посещаемость", value: "0%", icon: TrendingUp },
    { title: "Посещено занятий", value: "0", icon: Calendar },
    { title: "Текущий уровень", value: "-", icon: Award },
    { title: "Прогресс", value: "0%", icon: Target },
  ];

  const attendanceByMonth = statistics?.monthlyAttendance.map((item, index) => ({
    id: index.toString(),
    month: item.month,
    attendance: item.attendance,
    classes: item.classes,
  })) || [];

  const achievements = statistics?.achievements || [];

  const classProgress = statistics?.courseProgress.map((item, index) => ({
    id: item.courseId || index.toString(),
    className: item.courseName,
    level: item.status,
    progress: item.progress,
  })) || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Моя статистика</h1>
          <p className="text-muted-foreground">Просмотр прогресса и достижений</p>
        </div>
        <Select value={selectedPeriod} onValueChange={(value) => setSelectedPeriod(value as StatisticsPeriod)}>
          <SelectTrigger className="w-[180px]" data-testid="select-period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">За всё время</SelectItem>
            <SelectItem value="month">За месяц</SelectItem>
            <SelectItem value="week">За неделю</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="text-center py-8">Загрузка статистики...</div>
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
            <CardTitle>Динамика посещаемости</CardTitle>
            <CardDescription>Посещаемость по месяцам</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {attendanceByMonth.length === 0 ? (
                <div className="text-center text-muted-foreground py-4">Нет данных за выбранный период</div>
              ) : (
                attendanceByMonth.map((item) => (
                  <div key={item.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-semibold text-sm">{item.month}</h4>
                        <p className="text-xs text-muted-foreground">{item.classes} занятий</p>
                      </div>
                      <span className="text-sm font-medium">{item.attendance}%</span>
                    </div>
                    <Progress value={item.attendance} />
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Прогресс по курсам</CardTitle>
            <CardDescription>Текущий прогресс обучения</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {classProgress.length === 0 ? (
                <div className="text-center text-muted-foreground py-4">Нет данных о курсах</div>
              ) : (
                classProgress.map((cls) => (
                  <div key={cls.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-semibold text-sm">{cls.className}</h4>
                        <p className="text-xs text-muted-foreground">{cls.level}</p>
                      </div>
                      <Badge variant={cls.progress === 100 ? "default" : "secondary"}>
                        {cls.progress}%
                      </Badge>
                    </div>
                    <Progress value={cls.progress} />
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Достижения</CardTitle>
          <CardDescription>Заработанные и доступные награды</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {achievements.map((achievement) => (
              <div
                key={achievement.id}
                className={`rounded-lg border p-4 ${achievement.earned ? 'bg-primary/5 border-primary/20' : 'opacity-60'}`}
              >
                <div className="flex items-start gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-md ${achievement.earned ? 'bg-primary/10' : 'bg-muted'}`}>
                    <Award className={`h-5 w-5 ${achievement.earned ? 'text-primary' : 'text-muted-foreground'}`} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-sm">{achievement.title}</h4>
                      {achievement.earned && (
                        <Badge variant="default" className="ml-2">✓</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{achievement.description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Всего занятий</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics?.stats.totalClasses || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {selectedPeriod === "all" ? "За всё время" : selectedPeriod === "month" ? "За месяц" : "За неделю"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Пропущено</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics?.stats.missedClasses || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {statistics?.stats.totalClasses 
                ? `${Math.round((statistics.stats.missedClasses / statistics.stats.totalClasses) * 100)}% от всех занятий`
                : "0% от всех занятий"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Серия посещений</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics?.stats.currentStreak || 0} {statistics?.stats.currentStreak === 1 ? "день" : statistics?.stats.currentStreak && statistics.stats.currentStreak < 5 ? "дня" : "дней"}</div>
            <p className="text-xs text-muted-foreground mt-1">Текущая серия</p>
          </CardContent>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}
