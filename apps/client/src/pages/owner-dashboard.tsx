import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { GroupCard } from "@/components/class-card";
import { CreateEventDialog } from "@/components/create-event-dialog";
import { Users, DollarSign, Calendar, TrendingUp, Settings } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useQuery } from "@tanstack/react-query";
import type { Group } from "@shared/schema";
import { format, addDays } from "date-fns";
import { ru } from "date-fns/locale";
import { useLocation } from "wouter";
import { useState } from "react";
import {
  getGroupTitle,
  getGroupSchedule,
} from "@/lib/group-helpers";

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
  const nextDate = schedule ? getNextGroupDate(schedule.dayOfWeek) : null;
  const dateStr = nextDate ? format(nextDate, "d MMMM yyyy", { locale: ru }) : "Расписание не указано";
  
  return {
    id: cls.id,
    title: getGroupTitle(cls),
    trainer: "Не назначен", // TODO: Получить из groupStaff
    time: schedule ? `${schedule.startTime} - ${schedule.endTime}` : "—",
    date: dateStr,
    location: "Зал А", // TODO: Получить из defaultLocationId
    attendees: 0, // TODO: Получить из groupStudents
    capacity: 20,
    status: "scheduled" as const,
  };
}

export default function OwnerDashboard() {
  const [, setLocation] = useLocation();
  const [showStats, setShowStats] = useState(true);
  const [showGroupes, setShowGroupes] = useState(true);
  const [isCreateEventDialogOpen, setIsCreateEventDialogOpen] = useState(false);
  
  const { data: classes = [], isLoading } = useQuery<Group[]>({
    queryKey: ["/api/classes"],
  });

  const recentGroupes = classes.slice(0, 3).map(transformGroupToCard);

  const stats = [
    { title: "Активные ученики", value: "248", icon: Users, trend: { value: "+12% за месяц", isPositive: true } },
    { title: "Доход за месяц", value: "₽ 342,500", icon: DollarSign, trend: { value: "+8% за месяц", isPositive: true } },
    { title: "Активные события", value: classes.length.toString(), icon: Calendar, trend: { value: "+5% за месяц", isPositive: true } },
    { title: "Средняя посещаемость", value: "87%", icon: TrendingUp, trend: { value: "+3% за месяц", isPositive: true } },
  ];

  const revenueData = [
    { id: "1", month: "Сентябрь", revenue: "₽ 315,000", expenses: "₽ 180,000", profit: "₽ 135,000" },
    { id: "2", month: "Октябрь", revenue: "₽ 342,500", expenses: "₽ 195,000", profit: "₽ 147,500" },
  ];

  const revenueColumns = [
    { key: "month", label: "Месяц" },
    { key: "revenue", label: "Доход" },
    { key: "expenses", label: "Расходы" },
    { key: "profit", label: "Прибыль" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Панель владельца</h1>
          <p className="text-muted-foreground">Обзор работы учебного заведения</p>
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
                  id="show-classes" 
                  checked={showGroupes} 
                  onCheckedChange={(checked) => setShowGroupes(checked as boolean)}
                  data-testid="checkbox-show-classes"
                />
                <Label htmlFor="show-classes">Показывать ближайшие события</Label>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview" data-testid="tab-overview">Обзор</TabsTrigger>
          <TabsTrigger value="classes" data-testid="tab-classes">События</TabsTrigger>
          <TabsTrigger value="finances" data-testid="tab-finances">Финансы</TabsTrigger>
          <TabsTrigger value="reports" data-testid="tab-reports">Отчёты</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {showStats && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {stats.map((stat) => (
                <StatCard key={stat.title} {...stat} />
              ))}
            </div>
          )}

          {showGroupes && (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold">Ближайшие события</h2>
                <Button data-testid="button-create-class" onClick={() => setLocation("/events")}>Создать событие</Button>
              </div>
              {isLoading ? (
                <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {recentGroupes.map((cls) => (
                    <GroupCard key={cls.id} {...cls} clickable />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="classes" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Все события</h2>
            <Button data-testid="button-create-class" onClick={() => setIsCreateEventDialogOpen(true)}>Создать событие</Button>
          </div>
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {classes.map(transformGroupToCard).map((cls) => (
                <GroupCard key={cls.id} {...cls} clickable />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="finances" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Финансовая отчётность</CardTitle>
              <CardDescription>P&L отчёт за последние месяцы</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable data={revenueData} columns={revenueColumns} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reports" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Операционные отчёты</CardTitle>
              <CardDescription>Статистика работы учебного заведения</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border p-4">
                  <h3 className="font-semibold mb-2">Посещаемость</h3>
                  <p className="text-3xl font-bold">87%</p>
                  <p className="text-sm text-muted-foreground">Средняя за месяц</p>
                </div>
                <div className="rounded-lg border p-4">
                  <h3 className="font-semibold mb-2">Активных тренеров</h3>
                  <p className="text-3xl font-bold">12</p>
                  <p className="text-sm text-muted-foreground">Работают в этом месяце</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <CreateEventDialog
        open={isCreateEventDialogOpen}
        onOpenChange={setIsCreateEventDialogOpen}
        selectedDate={null}
      />
    </div>
  );
}
