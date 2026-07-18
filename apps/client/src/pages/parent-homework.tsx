import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, Clock, FileText, Download, CheckCircle2, AlertCircle } from "lucide-react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
// TODO: Заменить на Event.materials.homework
interface Homework {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  attachments?: any[];
  submissions?: any[];
}

export default function ParentHomework() {
  const { data: homeworkList = [], isLoading } = useQuery<Homework[]>({
    queryKey: ["/api/homework"],
  });

  const childName = "Ребёнок";

  const childHomework = homeworkList.filter((hw) =>
    hw.assignedTo.includes(childName)
  );

  const getStatusBadge = (homework: Homework) => {
    const submission = homework.submissions?.find(
      (s: any) => s.studentName === childName
    );
    
    if (submission?.status === "checked") {
      return <Badge variant="default" className="gap-1"><CheckCircle2 className="h-3 w-3" />Проверено</Badge>;
    }
    
    if (submission?.status === "completed") {
      return <Badge className="gap-1"><Clock className="h-3 w-3" />На проверке</Badge>;
    }

    if (homework.dueDate) {
      const dueDate = new Date(homework.dueDate);
      const now = new Date();
      if (dueDate < now) {
        return <Badge variant="destructive" className="gap-1"><AlertCircle className="h-3 w-3" />Просрочено</Badge>;
      }
    }

    return <Badge variant="secondary">Назначено</Badge>;
  };

  const getSubmissionInfo = (homework: Homework) => {
    const submission = homework.submissions?.find(
      (s: any) => s.studentName === childName
    );
    
    if (submission) {
      return (
        <div className="mt-3 pt-3 border-t space-y-2">
          {submission.submittedAt && (
            <p className="text-sm text-muted-foreground">
              <strong>Отправлено:</strong> {format(new Date(submission.submittedAt), "d MMM yyyy, HH:mm", { locale: ru })}
            </p>
          )}
          {submission.notes && (
            <p className="text-sm">
              <strong>Комментарии:</strong> {submission.notes}
            </p>
          )}
          {submission.grade && (
            <p className="text-sm">
              <strong>Оценка:</strong> <Badge variant="default">{submission.grade}</Badge>
            </p>
          )}
        </div>
      );
    }
    return null;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Загрузка...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Домашние задания ребёнка</h1>
        <p className="text-muted-foreground">
          Следите за успеваемостью и выполнением заданий
        </p>
      </div>

      {childHomework.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">Нет домашних заданий</h3>
            <p className="text-sm text-muted-foreground">
              У вашего ребёнка пока нет назначенных домашних заданий
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {childHomework.map((homework) => (
            <Card key={homework.id} data-testid={`card-homework-${homework.id}`}>
              <CardHeader>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <CardTitle className="text-xl mb-2">{homework.title}</CardTitle>
                    <CardDescription>
                      Задал: {homework.assignedBy}
                    </CardDescription>
                  </div>
                  {getStatusBadge(homework)}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {homework.description && (
                  <p className="text-sm">{homework.description}</p>
                )}

                <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                  {homework.dueDate && (
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      <span>
                        Срок сдачи: {format(new Date(homework.dueDate), "d MMM yyyy", { locale: ru })}
                      </span>
                    </div>
                  )}
                  {homework.createdAt && (
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4" />
                      <span>
                        Создано: {format(new Date(homework.createdAt), "d MMM yyyy", { locale: ru })}
                      </span>
                    </div>
                  )}
                </div>

                {homework.attachments && homework.attachments.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-semibold text-sm">Материалы:</h4>
                    <div className="flex flex-wrap gap-2">
                      {homework.attachments.map((attachment: any, index: number) => (
                        <Button
                          key={index}
                          variant="outline"
                          size="sm"
                          asChild
                          data-testid={`button-download-attachment-${index}`}
                        >
                          <a
                            href={attachment}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="gap-2"
                          >
                            <Download className="h-3 w-3" />
                            Файл {index + 1}
                          </a>
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {getSubmissionInfo(homework)}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
