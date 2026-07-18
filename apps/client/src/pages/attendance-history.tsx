import { useState, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRole } from "@/hooks/use-permissions";
import { useActivitiesQuery } from "@/hooks/use-activities";
import { useEventsQuery } from "@/hooks/use-events";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ParticipantLink } from "@/components/participant-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download } from "lucide-react";
import { useAttendanceHistoryQuery, type AttendanceHistoryRecord, type AttendanceHistoryQuery } from "@/hooks/use-attendance";
import { format, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { ru } from "date-fns/locale";

/**
 * Унифицированная страница истории посещаемости
 * Используется для всех ролей (Owner, Admin, Trainer)
 * Доступ контролируется через ProtectedRoute с разрешением attendance.viewHistory
 */
export default function AttendanceHistory() {
  const role = useRole();
  const isMobile = useIsMobile();
  const isTrainer = role === "Trainer";

  // Фильтры
  const [selectedEventId, setSelectedEventId] = useState<string>("all");
  const [selectedActivityId, setSelectedActivityId] = useState<string>("all");
  const [selectedParticipantGroupId, setSelectedParticipantGroupId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("all");
  const [dateRange, setDateRange] = useState<"current" | "last" | "all">("current");
  const [searchStudent, setSearchStudent] = useState<string>("");

  // Получаем данные для фильтров
  const { data: activities = [] } = useActivitiesQuery();
  const { data: events = [] } = useEventsQuery();

  // Формируем query параметры для API
  const queryParams: AttendanceHistoryQuery = useMemo(() => {
    const params: AttendanceHistoryQuery = {
      limit: 1000, // Большой лимит для истории
    };

    if (selectedEventId !== "all") {
      params.eventId = selectedEventId;
    }

    if (selectedActivityId !== "all") {
      params.activityId = selectedActivityId;
    }

    if (selectedParticipantGroupId !== "all") {
      params.participantGroupId = selectedParticipantGroupId;
    }

    if (selectedStatus !== "all") {
      params.status = selectedStatus as AttendanceHistoryQuery["status"];
    }

    if (selectedStudentId !== "all") {
      params.studentId = selectedStudentId;
    }

    // Фильтр по датам
    const now = new Date();
    if (dateRange === "current") {
      params.startDate = startOfMonth(now).toISOString();
      params.endDate = endOfMonth(now).toISOString();
    } else if (dateRange === "last") {
      const lastMonth = subMonths(now, 1);
      params.startDate = startOfMonth(lastMonth).toISOString();
      params.endDate = endOfMonth(lastMonth).toISOString();
    }
    // "all" - не добавляем фильтр по датам

    return params;
  }, [selectedEventId, selectedActivityId, selectedParticipantGroupId, selectedStatus, selectedStudentId, dateRange]);

  // Получаем данные из API
  const { data: historyData, isLoading } = useAttendanceHistoryQuery(queryParams);

  const attendanceHistory = historyData?.records || [];

  // Фильтрация по поиску ученика (клиентская фильтрация)
  const filteredHistory = useMemo(() => {
    if (!searchStudent) return attendanceHistory;
    return attendanceHistory.filter(record =>
      record.student.fullName.toLowerCase().includes(searchStudent.toLowerCase())
    );
  }, [attendanceHistory, searchStudent]);

  // Получаем уникальные события для фильтров
  const uniqueEvents = useMemo(() => {
    const eventMap = new Map<string, { id: string; title: string }>();
    attendanceHistory.forEach(record => {
      if (!eventMap.has(record.event.id)) {
        eventMap.set(record.event.id, {
          id: record.event.id,
          title: record.event.title,
        });
      }
    });
    return Array.from(eventMap.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [attendanceHistory]);

  const uniqueStudentNames = useMemo(() => {
    const names = new Set(attendanceHistory.map(r => r.student.fullName));
    return Array.from(names).sort();
  }, [attendanceHistory]);

  // Статистика
  const totalRecords = filteredHistory.length;
  const presentCount = filteredHistory.filter(r => r.status === "present").length;
  const attendanceRate = totalRecords > 0 ? Math.round((presentCount / totalRecords) * 100) : 0;

  // Функции для работы со статусами
  const getStatusBadge = (status: AttendanceHistoryRecord["status"]) => {
    switch (status) {
      case "booked":
        return <Badge variant="outline">Записан</Badge>;
      case "present":
        return <Badge variant="default">Присутствовал</Badge>;
      case "absent":
        return <Badge variant="destructive">Пропустил</Badge>;
      case "warned":
        return <Badge variant="secondary">Предупредил</Badge>;
      case "late":
        return <Badge variant="outline">Опоздал</Badge>;
    }
  };

  const getStatusPriority = (status: AttendanceHistoryRecord["status"]) => {
    const priorities = {
      absent: 5,
      warned: 4,
      late: 3,
      booked: 2,
      present: 1,
    };
    return priorities[status];
  };

  // Подготовка данных для матрицы
  const matrixData = useMemo(() => {
    const students = Array.from(new Set(filteredHistory.map(r => r.student.fullName))).sort();
    
    // Группируем по датам (по startTime события)
    const dates = Array.from(
      new Set(
        filteredHistory.map(r => format(new Date(r.event.startTime), "dd.MM.yyyy", { locale: ru }))
      )
    ).sort((a, b) => {
      const [dayA, monthA, yearA] = a.split('.');
      const [dayB, monthB, yearB] = b.split('.');
      const dateA = new Date(parseInt(yearA), parseInt(monthA) - 1, parseInt(dayA));
      const dateB = new Date(parseInt(yearB), parseInt(monthB) - 1, parseInt(dayB));
      return dateB.getTime() - dateA.getTime();
    });

    // Создаем карту: student -> date -> status
    const statusMap = new Map<string, Map<string, AttendanceHistoryRecord["status"]>>();
    
    filteredHistory.forEach(record => {
      const studentName = record.student.fullName;
      const date = format(new Date(record.event.startTime), "dd.MM.yyyy", { locale: ru });
      
      if (!statusMap.has(studentName)) {
        statusMap.set(studentName, new Map());
      }
      
      const studentMap = statusMap.get(studentName)!;
      const existingStatus = studentMap.get(date);
      
      // Если нет статуса, или новый статус хуже, обновляем
      if (!existingStatus || getStatusPriority(record.status) > getStatusPriority(existingStatus)) {
        studentMap.set(date, record.status);
      }
    });

    return { students, dates, statusMap };
  }, [filteredHistory]);

  const getStatusColor = (status: AttendanceHistoryRecord["status"] | undefined) => {
    if (!status) return "bg-muted/50";
    
    switch (status) {
      case "booked":
        return "bg-gray-500/20 border-gray-500";
      case "present":
        return "bg-green-500/20 border-green-500";
      case "absent":
        return "bg-red-500/20 border-red-500";
      case "warned":
        return "bg-blue-500/20 border-blue-500";
      case "late":
        return "bg-yellow-500/20 border-yellow-500";
      default:
        return "bg-muted/50";
    }
  };

  const getStatusTitle = (status: AttendanceHistoryRecord["status"] | undefined) => {
    if (!status) return "Нет данных";
    
    switch (status) {
      case "booked":
        return "Записан";
      case "present":
        return "Присутствовал";
      case "absent":
        return "Пропустил";
      case "warned":
        return "Предупредил";
      case "late":
        return "Опоздал";
      default:
        return "Нет данных";
    }
  };

  // Экспорт в CSV
  const handleExport = () => {
    const headers = ["Дата", "Событие", ...(isTrainer ? [] : ["Тренер"]), "Ученик", "Статус"];
    const rows = filteredHistory.map(record => {
      const date = format(new Date(record.event.startTime), "dd.MM.yyyy", { locale: ru });
      const statusLabels: Record<AttendanceHistoryRecord["status"], string> = {
        booked: "Записан",
        present: "Присутствовал",
        absent: "Пропустил",
        warned: "Предупредил",
        late: "Опоздал",
      };
      
      const row = [
        date,
        record.event.title,
        ...(isTrainer ? [] : ["-"]), // TODO: Добавить имя тренера из eventStaff
        record.student.fullName,
        statusLabels[record.status],
      ];
      
      return row;
    });

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(",")),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `attendance-history-${format(new Date(), "yyyy-MM-dd")}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (isLoading) {
    return (
      <div className="space-y-6 p-4 sm:p-6">
        <div className="text-center">Загрузка...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">История посещаемости</h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            {isTrainer ? "Просмотр истории посещений ваших событий" : "Просмотр истории посещений по всем событиям и тренерам"}
          </p>
        </div>
        <Button onClick={handleExport} data-testid="button-export" className="w-full sm:w-auto">
          <Download className="h-4 w-4 mr-2" />
          Экспортировать CSV
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Фильтры</CardTitle>
          <CardDescription>Выберите параметры для фильтрации истории посещаемости</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label htmlFor="event-filter">Событие</Label>
              <Select value={selectedEventId} onValueChange={setSelectedEventId}>
                <SelectTrigger id="event-filter">
                  <SelectValue placeholder="Все события" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все события</SelectItem>
                  {uniqueEvents.map((event) => (
                    <SelectItem key={event.id} value={event.id}>
                      {event.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="activity-filter">Тренировка</Label>
              <Select value={selectedActivityId} onValueChange={setSelectedActivityId}>
                <SelectTrigger id="activity-filter">
                  <SelectValue placeholder="Все тренировки" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все тренировки</SelectItem>
                  {activities.map((activity) => (
                    <SelectItem key={activity.id} value={activity.id}>
                      {activity.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="status-filter">Статус</Label>
              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger id="status-filter">
                  <SelectValue placeholder="Все статусы" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все статусы</SelectItem>
                  <SelectItem value="booked">Записан</SelectItem>
                  <SelectItem value="present">Присутствовал</SelectItem>
                  <SelectItem value="absent">Пропустил</SelectItem>
                  <SelectItem value="warned">Предупредил</SelectItem>
                  <SelectItem value="late">Опоздал</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="date-range-filter">Период</Label>
              <Select value={dateRange} onValueChange={(value) => setDateRange(value as typeof dateRange)}>
                <SelectTrigger id="date-range-filter">
                  <SelectValue placeholder="Период" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="current">Текущий месяц</SelectItem>
                  <SelectItem value="last">Прошлый месяц</SelectItem>
                  <SelectItem value="all">Все время</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="search-student">Поиск ученика</Label>
              <Input
                id="search-student"
                placeholder="Имя ученика..."
                value={searchStudent}
                onChange={(e) => setSearchStudent(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Статистика</CardTitle>
          <CardDescription>Общая статистика по отфильтрованным записям</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">Всего записей:</span> {totalRecords}
            </div>
            <div>
              <span className="text-muted-foreground">Присутствовали:</span> {presentCount}
            </div>
            <div>
              <span className="text-muted-foreground">Процент посещаемости:</span> {attendanceRate}%
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle>Матрица посещаемости</CardTitle>
              <CardDescription>
                Учеников: {matrixData.students.length} • Дат: {matrixData.dates.length}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2 sm:gap-4 text-xs">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border bg-green-500/20 border-green-500"></div>
                <span>Присутствовал</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border bg-yellow-500/20 border-yellow-500"></div>
                <span>Опоздал</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border bg-blue-500/20 border-blue-500"></div>
                <span>Предупредил</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border bg-gray-500/20 border-gray-500"></div>
                <span>Записан</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border bg-red-500/20 border-red-500"></div>
                <span>Пропустил</span>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isMobile ? (
            <div className="space-y-4">
              {matrixData.students.map((student) => (
                <div key={student} className="border rounded-lg p-4">
                  <div className="font-medium mb-2">{student}</div>
                  <div className="grid grid-cols-5 gap-2">
                    {matrixData.dates.slice(0, 5).map((date) => {
                      const status = matrixData.statusMap.get(student)?.get(date);
                      return (
                        <div key={date} className="text-center">
                          <div className={`w-full h-8 rounded border ${getStatusColor(status)}`} title={getStatusTitle(status)}></div>
                          <div className="text-xs mt-1">{date}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="sticky left-0 bg-background z-10 min-w-[150px]">Ученик</TableHead>
                    {matrixData.dates.map((date) => (
                      <TableHead key={date} className="text-center min-w-[80px]">
                        {date}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrixData.students.map((student) => (
                    <TableRow key={student}>
                      <TableCell className="sticky left-0 bg-background z-10 font-medium">
                        <ParticipantLink name={student} asText />
                      </TableCell>
                      {matrixData.dates.map((date) => {
                        const status = matrixData.statusMap.get(student)?.get(date);
                        return (
                          <TableCell key={date} className="text-center p-1">
                            <div
                              className={`w-full h-8 rounded border ${getStatusColor(status)}`}
                              title={getStatusTitle(status)}
                            ></div>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Детальный список</CardTitle>
          <CardDescription>Полный список записей посещаемости</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredHistory.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              Нет записей посещаемости
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Дата</TableHead>
                    <TableHead>Событие</TableHead>
                    {!isTrainer && <TableHead>Тренер</TableHead>}
                    <TableHead>Ученик</TableHead>
                    <TableHead>Статус</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredHistory.map((record) => (
                    <TableRow key={record.id}>
                      <TableCell>
                        {format(new Date(record.event.startTime), "dd.MM.yyyy HH:mm", { locale: ru })}
                      </TableCell>
                      <TableCell>{record.event.title}</TableCell>
                      {!isTrainer && (
                        <TableCell>
                          {/* TODO: Добавить имя тренера из eventStaff */}
                          -
                        </TableCell>
                      )}
                      <TableCell>
                        <ParticipantLink name={record.student.fullName} asText />
                      </TableCell>
                      <TableCell>{getStatusBadge(record.status)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
