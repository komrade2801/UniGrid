import { useState } from "react";
import { StatCard } from "@/components/stat-card";
import { GroupCard } from "@/components/class-card";
import { DataTable } from "@/components/data-table";
import { Calendar, Users, TrendingUp, ClipboardCheck, Settings, Bell } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ParticipantLink } from "@/components/participant-link";
import { useQuery } from "@tanstack/react-query";
import type { Group } from "@shared/schema";
import { format, addDays } from "date-fns";
import { ru } from "date-fns/locale";
import { useLocation } from "wouter";
import {
  getGroupTitle,
  getGroupSchedule,
} from "@/lib/group-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

function getNextGroupDate(dayOfWeek: number): Date {
  const today = new Date();
  const currentDay = today.getDay();
  let daysToAdd = dayOfWeek - currentDay;
  
  if (daysToAdd < 0) {
    daysToAdd += 7;
  }
  
  return addDays(today, daysToAdd);
}

function transformGroupToCard(cls: Group) {
  const schedule = getGroupSchedule(cls);
  if (!schedule) {
    return {
      id: cls.id,
      title: getGroupTitle(cls),
      trainer: "Вы",
      time: "—",
      date: "Расписание не указано",
      location: "Зал А",
      attendees: 0,
      capacity: 20,
      status: "scheduled" as const,
      isToday: false,
      isCompleted: false,
    };
  }

  const nextDate = getNextGroupDate(schedule.dayOfWeek);
  const dateStr = format(nextDate, "d MMMM yyyy", { locale: ru });
  
  const now = new Date();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const classDate = new Date(nextDate);
  classDate.setHours(0, 0, 0, 0);
  const isToday = classDate.getTime() === today.getTime();
  
  const [endHour, endMinute] = schedule.endTime.split(':').map(Number);
  const endTime = new Date();
  endTime.setHours(endHour, endMinute, 0, 0);
  const isCompleted = isToday && now > endTime;
  
  const status: "scheduled" | "completed" = isCompleted ? "completed" : "scheduled";
  
  return {
    id: cls.id,
    title: getGroupTitle(cls),
    trainer: "Вы",
    time: `${schedule.startTime} - ${schedule.endTime}`,
    date: dateStr,
    location: "Зал А", // TODO: Получить из defaultLocationId
    attendees: 0, // TODO: Получить из groupStudents
    capacity: 20,
    status,
    isToday: isToday && !isCompleted,
    isCompleted,
  };
}

export default function TrainerDashboard() {
  const [, setLocation] = useLocation();
  const [showStats, setShowStats] = useState(true);
  const [showGroupes, setShowGroupes] = useState(true);
  const [showStudents, setShowStudents] = useState(true);
  
  const { data: classes = [], isLoading } = useQuery<Group[]>({
    queryKey: ["/api/classes"],
  });

  const trainerGroupes = classes.map(transformGroupToCard);

  const todayGroupes = trainerGroupes.filter(cls => cls.isToday);
  const myGroupes = todayGroupes;

  const allTrainerGroupes = classes;
  
  const stats = [
    { title: "Мои события", value: allTrainerGroupes.length.toString(), icon: Calendar },
    { title: "Мои ученики", value: "45", icon: Users },
    { title: "Средняя посещаемость", value: "89%", icon: TrendingUp },
    { title: "Событий сегодня", value: todayGroupes.length.toString(), icon: ClipboardCheck },
  ];

  const students = [
    { id: "1", name: "Иван Иванов", attendance: "95%", lastGroup: "14.10.2025", status: "active" },
    { id: "2", name: "Мария Петрова", attendance: "88%", lastGroup: "14.10.2025", status: "active" },
    { id: "3", name: "Сергей Сидоров", attendance: "72%", lastGroup: "10.10.2025", status: "warning" },
  ];

  const studentColumns = [
    {
      key: "name",
      label: "Имя",
      render: (item: typeof students[0]) => (
        <ParticipantLink name={item.name} asText />
      ),
    },
    { key: "attendance", label: "Посещаемость" },
    { key: "lastGroup", label: "Последнее событие" },
    {
      key: "status",
      label: "Статус",
      render: (item: typeof students[0]) => (
        <Badge variant={item.status === "active" ? "default" : "destructive"}>
          {item.status === "active" ? "Активен" : "Требует внимания"}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Панель тренера</h1>
          <p className="text-muted-foreground">Управление событиями и учениками</p>
        </div>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline" size="icon" data-testid="button-dashboard-settings">
              <Settings className="h-4 w-4" />
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Настройки панели</DialogTitle>
              <DialogDescription>
                Выберите, какие виджеты отображать на панели
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="show-stats"
                  checked={showStats}
                  onCheckedChange={(checked) => setShowStats(checked as boolean)}
                />
                <Label htmlFor="show-stats">Показать статистику</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="show-classes"
                  checked={showGroupes}
                  onCheckedChange={(checked) => setShowGroupes(checked as boolean)}
                />
                <Label htmlFor="show-classes">Показать события сегодня</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="show-students"
                  checked={showStudents}
                  onCheckedChange={(checked) => setShowStudents(checked as boolean)}
                />
                <Label htmlFor="show-students">Показать учеников</Label>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {showStats && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <StatCard key={stat.title} {...stat} />
          ))}
        </div>
      )}

      {todayGroupes.length > 0 && (
        <Alert data-testid="alert-attendance">
          <Bell className="h-4 w-4" />
          <AlertTitle>Отметьте посещаемость</AlertTitle>
          <AlertDescription>
            <p className="mb-3">
              У вас {todayGroupes.length} {todayGroupes.length === 1 ? 'событие' : todayGroupes.length < 5 ? 'события' : 'событий'} сегодня. Не забудьте отметить посещаемость учеников.
            </p>
            <div className="space-y-2">
              {todayGroupes.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between gap-4 p-2 rounded-md bg-muted/50">
                  <div className="flex-1">
                    <div className="font-medium">{cls.title}</div>
                    <div className="text-sm text-muted-foreground">{cls.time}</div>
                  </div>
                  <Button 
                    size="sm" 
                    onClick={() => setLocation(`/events/${cls.id}/attendance`)}
                    data-testid={`button-go-to-attendance-${cls.id}`}
                  >
                    Отметить
                  </Button>
                </div>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      {showGroupes && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">Мои события сегодня</h2>
            <Button data-testid="button-mark-attendance">Отметить посещаемость</Button>
          </div>
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myGroupes.map((cls) => (
                <GroupCard
                  key={cls.id}
                  {...cls}
                  onAction={() => console.log("Mark attendance for", cls.id)}
                  actionLabel="Отметить посещаемость"
                  clickable
                />
              ))}
            </div>
          )}
        </div>
      )}

      {showStudents && (
        <Card>
          <CardHeader>
            <CardTitle>Мои ученики</CardTitle>
            <CardDescription>Статистика по ученикам</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              data={students}
              columns={studentColumns}
              onView={(item) => console.log("View student", item)}
              onEdit={(item) => console.log("Edit student stats", item)}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
