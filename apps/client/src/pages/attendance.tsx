import { useState, useEffect } from "react";
import { useParams, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ParticipantLink } from "@/components/participant-link";
import { ClassFilesSection } from "@/components/class-files-section";
import { ArrowLeft, Save } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useNavigateBack } from "@/hooks/use-navigate-back";
import { useEventAttendanceQuery, useSaveEventAttendanceMutation, type AttendanceStatus } from "@/hooks/use-attendance";
import { useEventQuery } from "@/hooks/use-events";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

/**
 * Универсальная страница посещаемости
 * Используется для всех ролей (Owner, Admin, Trainer)
 * Доступ контролируется через ProtectedRoute с разрешением attendance.mark
 */
export default function Attendance() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const [notes, setNotes] = useState("");
  const isMobile = useIsMobile();
  const goBack = useNavigateBack("/events");
  const { toast } = useToast();

  // Получаем событие
  const { data: event, isLoading: eventLoading } = useEventQuery(id || "");
  
  // Получаем посещаемость
  const { data: attendanceData, isLoading: attendanceLoading } = useEventAttendanceQuery(id);
  
  // Мутация для сохранения посещаемости
  const saveAttendanceMutation = useSaveEventAttendanceMutation();

  // Локальное состояние для записей посещаемости
  const [attendanceRecords, setAttendanceRecords] = useState<Array<{
    studentId: string;
    studentName: string;
    status: AttendanceStatus;
  }>>([]);

  // Обновляем локальное состояние при загрузке данных
  useEffect(() => {
    if (attendanceData?.records) {
      setAttendanceRecords(
        attendanceData.records.map(record => ({
          studentId: record.studentId,
          studentName: record.student.fullName,
          status: record.status,
        }))
      );
      // Устанавливаем примечания из события
      if (attendanceData.event.notes) {
        setNotes(attendanceData.event.notes);
      }
    }
  }, [attendanceData]);

  const handleStatusChange = (studentId: string, status: string) => {
    setAttendanceRecords(prev =>
      prev.map(record =>
        record.studentId === studentId
          ? { ...record, status: status as AttendanceStatus }
          : record
      )
    );
  };

  const handleSave = async () => {
    if (!id) return;

    try {
      await saveAttendanceMutation.mutateAsync({
        eventId: id,
        data: {
          records: attendanceRecords.map(record => ({
            studentId: record.studentId,
            status: record.status,
          })),
          notes: notes || undefined,
        },
      });

      toast({
        title: "Успешно",
        description: "Посещаемость сохранена",
      });

      setLocation("/events");
    } catch (error: any) {
      toast({
        title: "Ошибка",
        description: error?.message || "Не удалось сохранить посещаемость",
        variant: "destructive",
      });
    }
  };

  const getStatusBadge = (status: AttendanceStatus) => {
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

  const isLoading = eventLoading || attendanceLoading;

  if (isLoading) {
    return (
      <div className="space-y-6 p-4 sm:p-6">
        <div className="text-center">Загрузка...</div>
      </div>
    );
  }

  if (!event || !attendanceData) {
    return (
      <div className="space-y-6 p-4 sm:p-6">
        <div className="text-center text-destructive">Событие или посещаемость не найдены</div>
      </div>
    );
  }

  const presentCount = attendanceRecords.filter(r => r.status === "present").length;
  const totalCount = attendanceRecords.length;

  // Форматируем дату и время события
  const eventDate = event.startTime ? format(new Date(event.startTime), "d MMMM yyyy", { locale: ru }) : "";
  const eventTime = event.startTime && event.endTime
    ? `${format(new Date(event.startTime), "HH:mm", { locale: ru })} - ${format(new Date(event.endTime), "HH:mm", { locale: ru })}`
    : "";

  return (
    <div className="space-y-6 p-4 sm:p-6 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={goBack}
            data-testid="button-back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold">Посещаемость</h1>
            <p className="text-muted-foreground text-sm sm:text-base truncate">
              {event.title} - {eventDate}, {eventTime}
            </p>
          </div>
        </div>
        <Button
          onClick={handleSave}
          data-testid="button-save-attendance"
          className="w-full sm:w-auto sm:ml-auto"
          disabled={saveAttendanceMutation.isPending}
        >
          <Save className="h-4 w-4 mr-2" />
          {saveAttendanceMutation.isPending ? "Сохранение..." : "Сохранить"}
        </Button>
      </div>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Информация о событии</CardTitle>
            <CardDescription>
              Присутствовало: {presentCount} из {totalCount} учеников
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Дата:</span> {eventDate}
              </div>
              <div>
                <span className="text-muted-foreground">Время:</span> {eventTime}
              </div>
              <div>
                <span className="text-muted-foreground">Локация:</span> {attendanceData?.event.locationName || event.locationId}
              </div>
              <div>
                <span className="text-muted-foreground">Посещаемость:</span>{" "}
                {totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0}%
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Список учеников</CardTitle>
            <CardDescription>
              Отметьте присутствие и причины отсутствия учеников
            </CardDescription>
          </CardHeader>
          <CardContent>
            {attendanceRecords.length === 0 ? (
              <div className="text-center text-muted-foreground py-8">
                Нет записей посещаемости
              </div>
            ) : isMobile ? (
              <div className="space-y-3">
                {attendanceRecords.map((record, index) => (
                  <Card key={record.studentId} className="p-4 overflow-hidden">
                    <div className="space-y-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="font-medium text-sm text-muted-foreground w-6 flex-shrink-0">{index + 1}</div>
                        <Avatar className="h-12 w-12 flex-shrink-0">
                          <AvatarFallback className="text-sm">{record.studentName.slice(0, 2)}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0 overflow-hidden">
                          <ParticipantLink name={record.studentName} asText />
                          <div className="mt-1">{getStatusBadge(record.status)}</div>
                        </div>
                      </div>
                      <div className="pt-3 border-t space-y-2">
                        <Label className="text-sm font-medium block mb-2">Отметить посещаемость</Label>
                        <div className="grid grid-cols-2 gap-2 w-full">
                          <Button
                            variant={record.status === "booked" ? "default" : "outline"}
                            size="lg"
                            onClick={() => handleStatusChange(record.studentId, "booked")}
                            className="h-12 text-xs sm:text-sm font-medium whitespace-nowrap overflow-hidden text-ellipsis"
                            data-testid={`button-booked-${record.studentId}`}
                          >
                            📝 Записан
                          </Button>
                          <Button
                            variant={record.status === "present" ? "default" : "outline"}
                            size="lg"
                            onClick={() => handleStatusChange(record.studentId, "present")}
                            className="h-12 text-xs sm:text-sm font-medium whitespace-nowrap overflow-hidden text-ellipsis"
                            data-testid={`button-present-${record.studentId}`}
                          >
                            ✓ Присутствовал
                          </Button>
                          <Button
                            variant={record.status === "absent" ? "destructive" : "outline"}
                            size="lg"
                            onClick={() => handleStatusChange(record.studentId, "absent")}
                            className="h-12 text-xs sm:text-sm font-medium whitespace-nowrap overflow-hidden text-ellipsis"
                            data-testid={`button-absent-${record.studentId}`}
                          >
                            ✗ Пропустил
                          </Button>
                          <Button
                            variant={record.status === "warned" ? "default" : "outline"}
                            size="lg"
                            onClick={() => handleStatusChange(record.studentId, "warned")}
                            className="h-12 text-xs sm:text-sm font-medium whitespace-nowrap overflow-hidden text-ellipsis"
                            data-testid={`button-warned-${record.studentId}`}
                          >
                            📢 Предупредил
                          </Button>
                          <Button
                            variant={record.status === "late" ? "default" : "outline"}
                            size="lg"
                            onClick={() => handleStatusChange(record.studentId, "late")}
                            className="h-12 text-xs sm:text-sm font-medium whitespace-nowrap overflow-hidden text-ellipsis col-span-2"
                            data-testid={`button-late-${record.studentId}`}
                          >
                            ⏰ Опоздал
                          </Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>Ученик</TableHead>
                      <TableHead>Статус</TableHead>
                      <TableHead className="w-[300px]">Изменить статус</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {attendanceRecords.map((record, index) => (
                      <TableRow key={record.studentId}>
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Avatar className="h-8 w-8">
                              <AvatarFallback>{record.studentName.slice(0, 2)}</AvatarFallback>
                            </Avatar>
                            <ParticipantLink name={record.studentName} asText />
                          </div>
                        </TableCell>
                        <TableCell>{getStatusBadge(record.status)}</TableCell>
                        <TableCell>
                          <RadioGroup
                            value={record.status}
                            onValueChange={(value) => handleStatusChange(record.studentId, value)}
                            data-testid={`radio-status-${record.studentId}`}
                          >
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="booked" id={`${record.studentId}-booked`} />
                              <Label htmlFor={`${record.studentId}-booked`} className="text-sm font-normal cursor-pointer">Записан</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="present" id={`${record.studentId}-present`} />
                              <Label htmlFor={`${record.studentId}-present`} className="text-sm font-normal cursor-pointer">Присутствовал</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="absent" id={`${record.studentId}-absent`} />
                              <Label htmlFor={`${record.studentId}-absent`} className="text-sm font-normal cursor-pointer">Пропустил</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                            <RadioGroupItem value="warned" id={`${record.studentId}-warned`} />
                            <Label htmlFor={`${record.studentId}-warned`} className="text-sm font-normal cursor-pointer">Предупредил</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="late" id={`${record.studentId}-late`} />
                              <Label htmlFor={`${record.studentId}-late`} className="text-sm font-normal cursor-pointer">Опоздал</Label>
                            </div>
                          </RadioGroup>
                        </TableCell>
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
            <CardTitle>Примечания к событию</CardTitle>
            <CardDescription>
              Добавьте заметки о проведенном событии
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Textarea
              placeholder="Например: Отработали асаны стоя. Несколько учеников испытывали сложности с балансом..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              data-testid="textarea-class-notes"
            />
          </CardContent>
        </Card>

        <ClassFilesSection
          classInstanceId={id || ""}
          attachments={(event?.materials as any)?.attachments || []}
          isEditable={true}
        />
      </div>
    </div>
  );
}
