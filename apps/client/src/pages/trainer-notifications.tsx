import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bell, Calendar, Clock, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { Activity } from "@shared/schema";
import { format, addDays } from "date-fns";
import { ru } from "date-fns/locale";
import { useLocation } from "wouter";

function getNextGroupDate(dayOfWeek: number): Date {
  const today = new Date();
  const currentDay = today.getDay();
  let daysToAdd = dayOfWeek - currentDay;
  
  if (daysToAdd < 0) {
    daysToAdd += 7;
  }
  
  return addDays(today, daysToAdd);
}

function transformGroupToCard(activity: Activity) {
  const schedule = (activity.scheduleConfig as any);
  const dayOfWeek = schedule?.dayOfWeek ?? schedule?.slots?.[0]?.dayOfWeek;
  const startTime = schedule?.startTime ?? schedule?.slots?.[0]?.startTime;
  const endTime = schedule?.endTime ?? schedule?.slots?.[0]?.endTime;
  
  if (!dayOfWeek || !startTime || !endTime) {
    return {
      id: activity.id,
      title: activity.name,
      time: "—",
      date: "Расписание не указано",
      attendees: 0,
      isToday: false,
    };
  }
  
  const nextDate = getNextGroupDate(dayOfWeek);
  const dateStr = format(nextDate, "d MMMM yyyy", { locale: ru });
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const classDate = new Date(nextDate);
  classDate.setHours(0, 0, 0, 0);
  const isToday = classDate.getTime() === today.getTime();
  
  return {
    id: activity.id,
    title: activity.name,
    time: `${startTime} - ${endTime}`,
    date: dateStr,
    attendees: 0, // TODO: Получить через activity_assignments и participant_groups
    isToday: isToday,
  };
}

export default function TrainerNotifications() {
  const [, setLocation] = useLocation();
  
  const { data: classes = [] } = useQuery<Activity[]>({
    queryKey: ["/api/activities"],
  });

  const trainerGroupes = classes.map(transformGroupToCard);
  const todayGroupes = trainerGroupes.filter(cls => cls.isToday);
  
  // Mock general notifications
  const generalNotifications = [
    { 
      id: "1", 
      title: "Новое расписание", 
      message: "Расписание на следующую неделю обновлено", 
      date: "14.10.2025 15:30",
      read: false 
    },
    { 
      id: "2", 
      title: "Напоминание", 
      message: "Проверьте медицинские справки учеников", 
      date: "13.10.2025 10:00",
      read: true 
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Уведомления</h1>
        <p className="text-muted-foreground">Все важные уведомления и напоминания</p>
      </div>

      {todayGroupes.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-primary" />
                  Отметьте посещаемость
                </CardTitle>
                <CardDescription>
                  У вас {todayGroupes.length} {todayGroupes.length === 1 ? 'занятие' : todayGroupes.length < 5 ? 'занятия' : 'занятий'} сегодня
                </CardDescription>
              </div>
              <Badge variant="destructive" data-testid="badge-attendance-count">
                {todayGroupes.length}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {todayGroupes.map((cls) => (
                <div 
                  key={cls.id} 
                  className="flex items-center justify-between gap-4 p-4 rounded-lg border bg-card hover-elevate active-elevate-2"
                  data-testid={`notification-attendance-${cls.id}`}
                >
                  <div className="flex items-start gap-4 flex-1">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                      <Calendar className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold">{cls.title}</h3>
                      <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {cls.time}
                        </div>
                        <div className="flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {cls.attendees} учеников
                        </div>
                      </div>
                    </div>
                  </div>
                  <Button 
                    onClick={() => setLocation(`/activities/${cls.id}/attendance`)}
                    data-testid={`button-mark-attendance-${cls.id}`}
                  >
                    Отметить посещаемость
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Общие уведомления</CardTitle>
          <CardDescription>Системные уведомления и сообщения</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {generalNotifications.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Нет новых уведомлений
              </div>
            ) : (
              generalNotifications.map((notif) => (
                <div 
                  key={notif.id} 
                  className={`flex items-start justify-between gap-4 p-4 rounded-lg border ${
                    notif.read ? 'bg-muted/30' : 'bg-card'
                  }`}
                  data-testid={`notification-${notif.id}`}
                >
                  <div className="flex items-start gap-3 flex-1">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-md ${
                      notif.read ? 'bg-muted' : 'bg-primary/10'
                    }`}>
                      <Bell className={`h-5 w-5 ${notif.read ? 'text-muted-foreground' : 'text-primary'}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold">{notif.title}</h3>
                      <p className="text-sm text-muted-foreground mt-1">{notif.message}</p>
                      <p className="text-xs text-muted-foreground mt-2">{notif.date}</p>
                    </div>
                  </div>
                  {!notif.read && (
                    <Badge variant="default">Новое</Badge>
                  )}
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
