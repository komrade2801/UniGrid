import { useEventAttendanceQuery } from "@/hooks/use-attendance";
import { useRemoveEventAttendeeMutation } from "@/hooks/use-events";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Trash2, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useState } from "react";
import { cn } from "@/lib/utils";

interface EventParticipantsListProps {
  eventId: string;
  className?: string;
}

const STATUS_LABELS: Record<string, string> = {
  booked: "Записан",
  present: "Присутствовал",
  absent: "Пропустил",
  warned: "Предупредил",
  late: "Опоздал",
};

function getStatusLabel(status: string): string {
  return STATUS_LABELS[status] || status;
}

export function EventParticipantsList({ eventId, className }: EventParticipantsListProps) {
  const { data: attendanceData, isLoading } = useEventAttendanceQuery(eventId);
  const removeAttendeeMutation = useRemoveEventAttendeeMutation();
  const { toast } = useToast();
  const [studentToRemove, setStudentToRemove] = useState<{ id: string; name: string } | null>(null);

  const handleRemoveClick = (studentId: string, studentName: string) => {
    setStudentToRemove({ id: studentId, name: studentName });
  };

  const handleConfirmRemove = async () => {
    if (!studentToRemove) return;

    try {
      await removeAttendeeMutation.mutateAsync({
        eventId,
        studentId: studentToRemove.id,
      });
      toast({
        title: "Ученик удален",
        description: `${studentToRemove.name} больше не записан на это событие`,
      });
      setStudentToRemove(null);
    } catch (error) {
      // Показываем более понятное сообщение об ошибке
      const errorMessage = error instanceof Error 
        ? error.message 
        : "Не удалось удалить ученика";
      
      toast({
        title: "Невозможно удалить",
        description: errorMessage.includes("платеж") 
          ? "Запись связана с платежом. Для прошедших событий с оплатой удаление запрещено."
          : errorMessage,
        variant: "destructive",
      });
    }
  };

  if (isLoading) {
    return (
      <div className={cn("text-sm text-muted-foreground", className)}>
        Загрузка участников...
      </div>
    );
  }

  if (!attendanceData?.records || attendanceData.records.length === 0) {
    return (
      <div className={cn("text-sm text-muted-foreground", className)}>
        На это событие пока никто не записан
      </div>
    );
  }

  return (
    <>
      <div className={cn("space-y-2", className)}>
        <h3 className="text-sm font-medium">Записанные участники</h3>
        <div className="space-y-2">
          {attendanceData.records.map((record) => {
            const initials = record.student.fullName
              .split(" ")
              .map((n) => n[0])
              .join("")
              .toUpperCase()
              .slice(0, 2);

            // Проверяем, можно ли удалить запись
            // Нельзя удалять, если есть платеж
            const canRemove = !record.paymentId;

            return (
              <div
                key={record.studentId}
                className="flex items-center justify-between p-2 rounded-md border hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={record.student.avatarUrl || undefined} />
                    <AvatarFallback>
                      {initials || <User className="h-4 w-4" />}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm font-medium">{record.student.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      Статус: {getStatusLabel(record.status)}
                      {record.paymentId && (
                        <span className="ml-2 text-xs text-amber-600 dark:text-amber-400">
                          (Оплачено)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                {canRemove ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveClick(record.studentId, record.student.fullName)}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                ) : (
                  <div className="text-xs text-muted-foreground px-2" title="Нельзя удалить: запись связана с платежом">
                    Нельзя удалить
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <AlertDialog open={!!studentToRemove} onOpenChange={(open) => !open && setStudentToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить ученика из события?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить {studentToRemove?.name} из списка участников? 
              Это действие отменит запись на событие.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRemove}
              disabled={removeAttendeeMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {removeAttendeeMutation.isPending ? "Удаление..." : "Удалить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
