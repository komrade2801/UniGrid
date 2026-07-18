import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { Calendar, Users, MapPin, FileText, DollarSign, Settings } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ParticipantLink } from "@/components/participant-link";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import type { Activity } from "@shared/schema";
import { format, addDays } from "date-fns";
import { ru } from "date-fns/locale";
import { useState } from "react";
import { getActivitySchedule, getActivityTitle } from "@/lib/activity-helpers";

function getNextGroupDate(dayOfWeek: number): Date {
  const today = new Date();
  const currentDay = today.getDay();
  let daysToAdd = dayOfWeek - currentDay;
  
  if (daysToAdd < 0) {
    daysToAdd += 7;
  }
  
  return addDays(today, daysToAdd);
}

export default function AdminDashboard() {
  const [, setLocation] = useLocation();
  const [showStats, setShowStats] = useState(true);
  const [showDocuments, setShowDocuments] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [showPayments, setShowPayments] = useState(true);

  const { data: classes = [] } = useQuery<Activity[]>({
    queryKey: ["/api/activities"],
  });

  const stats = [
    { title: "События на неделе", value: "18", icon: Calendar },
    { title: "Активный персонал", value: "24", icon: Users },
    { title: "Оплаты за день", value: "₽ 13,500", icon: DollarSign },
    { title: "Документы на проверке", value: "5", icon: FileText },
  ];

  const pendingDocuments = [
    { id: "1", student: "Иван Иванов", document: "Медицинская справка", uploadDate: "10.10.2025", status: "pending" },
    { id: "2", student: "Мария Петрова", document: "Согласие родителей", uploadDate: "11.10.2025", status: "pending" },
    { id: "3", student: "Сергей Сидоров", document: "Медицинская справка", uploadDate: "11.10.2025", status: "approved" },
  ];

  const documentColumns = [
    { 
      key: "student", 
      label: "Ученик",
      render: (item: typeof pendingDocuments[0]) => (
        <ParticipantLink name={item.student} asText />
      ),
    },
    { key: "document", label: "Документ" },
    { key: "uploadDate", label: "Дата загрузки" },
    {
      key: "status",
      label: "Статус",
      render: (item: typeof pendingDocuments[0]) => (
        <Badge variant={item.status === "approved" ? "default" : "secondary"}>
          {item.status === "approved" ? "Одобрено" : "На проверке"}
        </Badge>
      ),
    },
  ];

  const upcomingEvents = classes.slice(0, 3).map(activity => {
    const schedule = getActivitySchedule(activity);
    const nextDate = schedule ? getNextGroupDate(schedule.dayOfWeek) : null;
    return {
      id: activity.id,
      title: getActivityTitle(activity),
      trainer: "Не назначен", // TODO: Получить из activity_assignments
      location: "Зал А", // TODO: Получить из defaultLocationId
      time: schedule ? schedule.startTime : "—",
      date: nextDate ? format(nextDate, "dd.MM.yyyy", { locale: ru }) : "Расписание не указано",
    };
  });

  const eventColumns = [
    { key: "title", label: "Название" },
    { 
      key: "trainer", 
      label: "Тренер",
      render: (item: typeof upcomingEvents[0]) => (
        <ParticipantLink name={item.trainer} asText />
      ),
    },
    { key: "location", label: "Локация" },
    { key: "time", label: "Время" },
    { key: "date", label: "Дата" },
  ];

  const recentPayments = [
    { id: "1", student: "Иван Иванов", amount: "₽ 5,000", type: "Абонемент", date: "14.10.2025", status: "completed" },
    { id: "2", student: "Мария Петрова", amount: "₽ 500", type: "Занятие", date: "14.10.2025", status: "completed" },
    { id: "3", student: "Сергей Сидоров", amount: "₽ 5,000", type: "Абонемент", date: "13.10.2025", status: "pending" },
    { id: "4", student: "Анна Кузнецова", amount: "₽ 3,000", type: "Пакет занятий", date: "13.10.2025", status: "completed" },
  ];

  const paymentColumns = [
    { 
      key: "student", 
      label: "Ученик",
      render: (item: typeof recentPayments[0]) => (
        <ParticipantLink name={item.student} asText />
      ),
    },
    { key: "type", label: "Тип оплаты" },
    { key: "amount", label: "Сумма" },
    { key: "date", label: "Дата" },
    {
      key: "status",
      label: "Статус",
      render: (item: typeof recentPayments[0]) => (
        <Badge variant={item.status === "completed" ? "default" : "secondary"}>
          {item.status === "completed" ? "Завершено" : "В обработке"}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Панель администратора</h1>
          <p className="text-muted-foreground">Управление процессами и персоналом</p>
        </div>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline" size="icon" data-testid="button-dashboard-settings">
              <Settings className="h-4 w-4" />
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Настройки дашборда</DialogTitle>
              <DialogDescription>
                Выберите, какие виджеты отображать на дашборде
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="show-stats" 
                  checked={showStats} 
                  onCheckedChange={(checked) => setShowStats(checked as boolean)}
                  data-testid="checkbox-show-stats"
                />
                <Label htmlFor="show-stats">Показывать статистику</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="show-documents" 
                  checked={showDocuments} 
                  onCheckedChange={(checked) => setShowDocuments(checked as boolean)}
                  data-testid="checkbox-show-documents"
                />
                <Label htmlFor="show-documents">Показывать проверку документов</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="show-events" 
                  checked={showEvents} 
                  onCheckedChange={(checked) => setShowEvents(checked as boolean)}
                  data-testid="checkbox-show-events"
                />
                <Label htmlFor="show-events">Показывать предстоящие события</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="show-payments" 
                  checked={showPayments} 
                  onCheckedChange={(checked) => setShowPayments(checked as boolean)}
                  data-testid="checkbox-show-payments"
                />
                <Label htmlFor="show-payments">Показывать последние оплаты</Label>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {showDocuments && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Проверка документов</CardTitle>
                  <CardDescription>Документы, ожидающие одобрения</CardDescription>
                </div>
                <Button variant="outline" size="sm" data-testid="button-view-all-documents">
                  Все документы
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <DataTable
                data={pendingDocuments}
                columns={documentColumns}
                onView={(item) => console.log("View document", item)}
              />
            </CardContent>
          </Card>
        )}

        {showEvents && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Предстоящие события</CardTitle>
                  <CardDescription>Расписание на сегодня</CardDescription>
                </div>
                <Button data-testid="button-create-event">Создать событие</Button>
              </div>
            </CardHeader>
            <CardContent>
              <DataTable
                data={upcomingEvents}
                columns={eventColumns}
                onEdit={(item) => console.log("Edit event", item)}
              />
            </CardContent>
          </Card>
        )}

        {showPayments && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Последние оплаты</CardTitle>
                  <CardDescription>Транзакции за сегодня</CardDescription>
                </div>
                <Button 
                  variant="outline" 
                  size="sm" 
                  data-testid="button-view-all-payments"
                  onClick={() => setLocation("/payments")}
                >
                  Все оплаты
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <DataTable
                data={recentPayments}
                columns={paymentColumns}
                onView={(item) => console.log("View payment", item)}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
