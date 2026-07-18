import { useState, useMemo } from "react";
import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { Users, Calendar, TrendingUp, MapPin, Award, FileCheck, AlertCircle, Trophy } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ParticipantLink } from "@/components/participant-link";
import {
  useAttendanceReportQuery,
  useEventsReportQuery,
  useLocationsReportQuery,
  useTrainersReportQuery,
  useGroupsReportQuery,
  usePaymentsReportQuery,
  useAthletesReportQuery,
} from "@/hooks/use-reports";

export default function OwnerReports() {
  const [isAbsenceDialogOpen, setIsAbsenceDialogOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<string>("attendance");
  const [selectedPeriod, setSelectedPeriod] = useState<string>("october");
  const isMobile = useIsMobile();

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

  // Запросы к API
  const { data: attendanceData, isLoading: attendanceLoading } = useAttendanceReportQuery(reportParams);
  const { data: eventsData, isLoading: eventsLoading } = useEventsReportQuery(reportParams);
  const { data: locationsData, isLoading: locationsLoading } = useLocationsReportQuery(reportParams);
  const { data: trainersData, isLoading: trainersLoading } = useTrainersReportQuery(reportParams);
  const { data: groupsData, isLoading: groupsLoading } = useGroupsReportQuery(reportParams);
  const { data: paymentsData, isLoading: paymentsLoading } = usePaymentsReportQuery(reportParams);
  const { data: athletesData, isLoading: athletesLoading } = useAthletesReportQuery(reportParams);

  const attendanceReport = attendanceData?.report || [];
  const eventsReport = eventsData?.report || [];
  const locationsReport = locationsData?.report || [];
  const trainersReport = trainersData?.report || [];
  const groupsReport = groupsData?.report || [];
  const paymentsDocsReport = paymentsData?.report || [];
  const athletesStats = athletesData?.report || [];

  const attendanceColumns = [
    { 
      key: "student", 
      label: "Ученик",
      render: (item: { student: string }) => <ParticipantLink name={item.student} asText />
    },
    { key: "group", label: "Группа" },
    { key: "attended", label: "Посещено" },
    { key: "missed", label: "Пропущено" },
    { key: "attendance", label: "%" },
    { key: "missedReason", label: "Причина пропусков" },
  ];

  return (
    <div className="space-y-6 bg-yellow-50 p-6 rounded-lg border-2 border-yellow-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold bg-yellow-400 text-black px-4 py-2 rounded inline-block">Отчёты</h1>
          <p className="text-muted-foreground text-sm sm:text-base">Детальные отчёты по всем аспектам работы клуба</p>
        </div>
        <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
          <SelectTrigger className="w-full sm:w-[180px]" data-testid="select-period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="october">Октябрь 2025</SelectItem>
            <SelectItem value="september">Сентябрь 2025</SelectItem>
            <SelectItem value="august">Август 2025</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="block sm:hidden">
        <div className="space-y-2">
          <Label htmlFor="report-select">Выберите отчёт</Label>
          <Select value={selectedReport} onValueChange={setSelectedReport}>
            <SelectTrigger id="report-select" className="w-full" data-testid="select-report-mobile">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="attendance"><span className="bg-yellow-400 text-black px-2 py-1 rounded">Посещаемость</span></SelectItem>
              <SelectItem value="events"><span className="bg-yellow-400 text-black px-2 py-1 rounded">Мероприятия</span></SelectItem>
              <SelectItem value="locations"><span className="bg-yellow-400 text-black px-2 py-1 rounded">Локации</span></SelectItem>
              <SelectItem value="trainers"><span className="bg-yellow-400 text-black px-2 py-1 rounded">Тренеры</span></SelectItem>
              <SelectItem value="groups"><span className="bg-yellow-400 text-black px-2 py-1 rounded">Группы</span></SelectItem>
              <SelectItem value="payments"><span className="bg-red-400 text-white px-2 py-1 rounded">Оплаты</span></SelectItem>
              <SelectItem value="athletes"><span className="bg-red-400 text-white px-2 py-1 rounded">Спортсмены</span></SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="hidden sm:block">
        <Tabs value={selectedReport} onValueChange={setSelectedReport}>
          <TabsList className="grid w-full grid-cols-4 lg:grid-cols-7">
            <TabsTrigger value="attendance" data-testid="tab-attendance" className="bg-yellow-400 text-black data-[state=active]:bg-yellow-500">Посещаемость</TabsTrigger>
            <TabsTrigger value="events" data-testid="tab-events" className="bg-yellow-400 text-black data-[state=active]:bg-yellow-500">Мероприятия</TabsTrigger>
            <TabsTrigger value="locations" data-testid="tab-locations" className="bg-yellow-400 text-black data-[state=active]:bg-yellow-500">Локации</TabsTrigger>
            <TabsTrigger value="trainers" data-testid="tab-trainers" className="bg-yellow-400 text-black data-[state=active]:bg-yellow-500">Тренеры</TabsTrigger>
            <TabsTrigger value="groups" data-testid="tab-groups" className="bg-yellow-400 text-black data-[state=active]:bg-yellow-500">Группы</TabsTrigger>
            <TabsTrigger value="payments" data-testid="tab-payments" className="bg-red-400 text-white data-[state=active]:bg-red-500">Оплаты</TabsTrigger>
            <TabsTrigger value="athletes" data-testid="tab-athletes" className="bg-red-400 text-white data-[state=active]:bg-red-500">Спортсмены</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="space-y-4">

          {/* Отчёт о посещаемости */}
          {selectedReport === "attendance" && (
            <div className="space-y-4">
          {attendanceLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Средняя посещаемость" value={attendanceData?.stats.averageAttendance || "0%"} icon={TrendingUp} />
            <StatCard title="Всего учеников" value={attendanceData?.stats.totalStudents.toString() || "0"} icon={Users} />
            <StatCard title="Пропусков" value={attendanceData?.stats.totalMissed.toString() || "0"} icon={AlertCircle} />
            <StatCard title="Идеальная посещаемость" value={attendanceData?.stats.perfectAttendance.toString() || "0"} icon={Award} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-yellow-400 text-black px-3 py-1 rounded inline-block">Отчёт о посещаемости</CardTitle>
              <CardDescription>Детальная информация о посещаемости с причинами пропусков</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={attendanceReport}
                columns={attendanceColumns}
                onView={(item) => console.log("View attendance", item)}
              />
              <div className="mt-4">
                <Dialog open={isAbsenceDialogOpen} onOpenChange={setIsAbsenceDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" data-testid="button-add-absence-reason">
                      Указать причину пропуска
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Указать причину пропуска</DialogTitle>
                      <DialogDescription>Добавьте причину пропуска занятия</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label>Ученик</Label>
                        <Select>
                          <SelectTrigger data-testid="select-student-absence">
                            <SelectValue placeholder="Выберите ученика" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1">Иван Иванов</SelectItem>
                            <SelectItem value="2">Мария Петрова</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Причина пропуска</Label>
                        <Textarea placeholder="Укажите причину..." data-testid="textarea-absence-reason" />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setIsAbsenceDialogOpen(false)}>Отмена</Button>
                      <Button onClick={() => setIsAbsenceDialogOpen(false)} data-testid="button-save-absence">Сохранить</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}

          {/* Отчёт по мероприятиям */}
          {selectedReport === "events" && (
            <div className="space-y-4">
          {eventsLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Всего мероприятий" value={eventsData?.stats.totalEvents.toString() || "0"} icon={Calendar} />
            <StatCard title="Участников" value={eventsData?.stats.totalParticipants.toString() || "0"} icon={Users} />
            <StatCard title="Затраты" value={eventsData?.stats.totalCosts || "₽ 0"} icon={TrendingUp} />
            <StatCard title="Призовых мест" value={eventsData?.stats.totalPrizes.toString() || "0"} icon={Trophy} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-yellow-400 text-black px-3 py-1 rounded inline-block">Отчёт по мероприятиям</CardTitle>
              <CardDescription>Тренировки, сборы, соревнования - участники, затраты, результаты</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={eventsReport}
                columns={[
                  { key: "event", label: "Мероприятие" },
                  { key: "date", label: "Дата" },
                  { key: "participants", label: "Участников" },
                  { key: "groups", label: "Групп" },
                  { key: "costs", label: "Затраты" },
                  { key: "results", label: "Результаты" },
                ]}
                onView={(item) => console.log("View event", item)}
              />
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}

          {/* Отчёт по локациям */}
          {selectedReport === "locations" && (
            <div className="space-y-4">
          {locationsLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Средняя загруженность" value={locationsData?.stats.averageUtilization || "0%"} icon={MapPin} />
            <StatCard title="Доход" value={locationsData?.stats.totalRevenue || "₽ 0"} icon={TrendingUp} />
            <StatCard title="Прибыль" value={locationsData?.stats.totalProfit || "₽ 0"} icon={Award} />
            <StatCard title="Средний ROI" value={locationsData?.stats.averageROI || "0%"} icon={Trophy} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-yellow-400 text-black px-3 py-1 rounded inline-block">Отчёт по локациям</CardTitle>
              <CardDescription>Загруженность и окупаемость локаций</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {locationsReport.map((location) => (
                <div key={location.id} className="rounded-lg border p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold">{location.location}</h4>
                    <Badge variant="default">{location.utilization}% загружен</Badge>
                  </div>
                  <Progress value={location.utilization} />
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground">Доход</p>
                      <p className="font-semibold">{location.revenue}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Расходы</p>
                      <p className="font-semibold">{location.costs}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Прибыль</p>
                      <p className="font-semibold text-chart-2">{location.profit}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">ROI</p>
                      <p className="font-semibold">{location.roi}</p>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}

          {/* Отчёт по тренерам */}
          {selectedReport === "trainers" && (
            <div className="space-y-4">
          {trainersLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Средняя загруженность" value={trainersData?.stats.averageUtilization || "0%"} icon={TrendingUp} />
            <StatCard title="Всего групп" value={trainersData?.stats.totalGroups.toString() || "0"} icon={Users} />
            <StatCard title="Всего учеников" value={trainersData?.stats.totalStudents.toString() || "0"} icon={Users} />
            <StatCard title="Индивидуальных занятий" value={trainersData?.stats.totalIndividual.toString() || "0"} icon={Award} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-yellow-400 text-black px-3 py-1 rounded inline-block">Отчёт по тренерам</CardTitle>
              <CardDescription>Загруженность, группы, доходность, индивидуальные занятия</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={trainersReport}
                columns={[
                  { 
                    key: "trainer", 
                    label: "Тренер",
                    render: (item: { trainer: string }) => <ParticipantLink name={item.trainer} asText />
                  },
                  { key: "utilization", label: "Загруженность %" },
                  { key: "groups", label: "Групп" },
                  { key: "students", label: "Учеников" },
                  { key: "individual", label: "Инд. занятий" },
                  { key: "revenue", label: "Доходность" },
                ]}
                onView={(item) => console.log("View trainer", item)}
              />
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}

          {/* Отчёт по группам */}
          {selectedReport === "groups" && (
            <div className="space-y-4">
          {groupsLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Всего групп" value={groupsData?.stats.totalGroups.toString() || "0"} icon={Users} />
            <StatCard title="Средняя наполненность" value={groupsData?.stats.averageCapacity || "0%"} icon={TrendingUp} />
            <StatCard title="Доход" value={groupsData?.stats.totalRevenue || "₽ 0"} icon={Award} />
            <StatCard title="Мероприятий" value={groupsData?.stats.totalEvents.toString() || "0"} icon={Calendar} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-yellow-400 text-black px-3 py-1 rounded inline-block">Отчёт по группам</CardTitle>
              <CardDescription>Наполненность, доход, участие в мероприятиях, уровни спортсменов</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={groupsReport}
                columns={[
                  { key: "group", label: "Группа" },
                  {
                    key: "students",
                    label: "Наполненность",
                    render: (item: { students: number; capacity: number }) => `${item.students}/${item.capacity}`,
                  },
                  { key: "revenue", label: "Доход" },
                  { key: "events", label: "Мероприятий" },
                  { key: "levels", label: "Уровни спортсменов" },
                ]}
                onView={(item) => console.log("View group", item)}
              />
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}

          {/* Отчёт по оплатам и документам */}
          {selectedReport === "payments" && (
            <div className="space-y-4">
          {paymentsLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Оплачено" value={paymentsData?.stats.paid.toString() || "0"} icon={Award} />
            <StatCard title="Задолженности" value={paymentsData?.stats.debts.toString() || "0"} icon={AlertCircle} />
            <StatCard title="Договоров" value={paymentsData?.stats.contracts.toString() || "0"} icon={FileCheck} />
            <StatCard title="Истёкших справок" value={paymentsData?.stats.expiredCerts.toString() || "0"} icon={AlertCircle} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-red-400 text-white px-3 py-1 rounded inline-block">Отчёт по оплатам и документам</CardTitle>
              <CardDescription>Статус оплаты, наличие договоров и медицинских справок</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={paymentsDocsReport}
                columns={[
                  { 
                    key: "student", 
                    label: "Ученик",
                    render: (item: { student: string }) => <ParticipantLink name={item.student} asText />
                  },
                  {
                    key: "paymentStatus",
                    label: "Оплата",
                    render: (item: { paymentStatus: string }) => (
                      <Badge variant={item.paymentStatus === "Оплачено" ? "default" : "destructive"}>
                        {item.paymentStatus}
                      </Badge>
                    ),
                  },
                  {
                    key: "contract",
                    label: "Договор",
                    render: (item: { contract: string }) => (
                      <Badge variant={item.contract === "Есть" ? "default" : "secondary"}>
                        {item.contract}
                      </Badge>
                    ),
                  },
                  {
                    key: "medCert",
                    label: "Мед. справка",
                    render: (item: { medCert: string }) => (
                      <Badge variant={item.medCert === "Есть" ? "default" : item.medCert === "Истекла" ? "destructive" : "secondary"}>
                        {item.medCert}
                      </Badge>
                    ),
                  },
                  { key: "certExpiry", label: "Срок действия справки" },
                ]}
                onView={(item) => console.log("View payment/docs", item)}
              />
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}

          {/* Статистика по спортсменам */}
          {selectedReport === "athletes" && (
            <div className="space-y-4">
          {athletesLoading ? (
            <div className="text-center py-8">Загрузка...</div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Всего спортсменов" value={athletesData?.stats.totalAthletes.toString() || "0"} icon={Users} />
            <StatCard title="Сдано экзаменов" value={athletesData?.stats.totalExams.toString() || "0"} icon={Award} />
            <StatCard title="Соревнований" value={athletesData?.stats.totalCompetitions.toString() || "0"} icon={Trophy} />
            <StatCard title="Побед" value={athletesData?.stats.totalWins.toString() || "0"} icon={Trophy} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="bg-red-400 text-white px-3 py-1 rounded inline-block">Статистика по спортсменам</CardTitle>
              <CardDescription>Прогресс, экзамены, соревнования, текущий уровень</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={athletesStats}
                columns={[
                  { 
                    key: "athlete", 
                    label: "Спортсмен",
                    render: (item: { athlete: string }) => <ParticipantLink name={item.athlete} asText />
                  },
                  { key: "level", label: "Текущий уровень" },
                  { key: "exams", label: "Сдано экзаменов" },
                  { key: "competitions", label: "Соревнований" },
                  { key: "wins", label: "Побед" },
                  { key: "training", label: "Тренировок" },
                  { key: "progress", label: "Прогресс" },
                ]}
                onView={(item) => console.log("View athlete", item)}
              />
            </CardContent>
          </Card>
          </>
          )}
          </div>
          )}
      </div>
    </div>
  );
}
