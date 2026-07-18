import { useState } from "react";
import { StatCard } from "@/components/stat-card";
import { PaymentForm } from "@/components/payment-form";
import { DocumentUpload } from "@/components/document-upload";
import { Calendar, TrendingUp, DollarSign, FileText, Settings } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ParticipantLink } from "@/components/participant-link";
import { useQuery } from "@tanstack/react-query";
import type { Group } from "@shared/schema";
import { useLocation } from "wouter";

export default function ParentDashboard() {
  const [, setLocation] = useLocation();
  const [showProfile, setShowProfile] = useState(true);
  const [showStats, setShowStats] = useState(true);
  const [showSchedule, setShowSchedule] = useState(true);
  const [showPayments, setShowPayments] = useState(true);
  const [showDocuments, setShowDocuments] = useState(true);
  
  const { data: classes = [] } = useQuery<Group[]>({
    queryKey: ["/api/classes"],
  });
  
  // TODO: remove mock data
  const stats = [
    { title: "Событий в месяц", value: "12", icon: Calendar },
    { title: "Посещаемость", value: "92%", icon: TrendingUp },
    { title: "К оплате", value: "₽ 5,000", icon: DollarSign },
    { title: "Документов", value: "3", icon: FileText },
  ];

  const childSchedule = [
    { id: "1", title: "Йога", time: "10:00 - 11:30", date: "15.10.2025", trainer: "Анна Смирнова", status: "upcoming" },
    { id: "2", title: "Танцы", time: "14:00 - 15:30", date: "16.10.2025", trainer: "Дмитрий Козлов", status: "upcoming" },
    { id: "3", title: "Йога", time: "10:00 - 11:30", date: "14.10.2025", trainer: "Анна Смирнова", status: "completed" },
  ];

  const documents = [
    {
      id: "1",
      name: "medical-certificate.pdf",
      type: "application/pdf",
      uploadDate: "10.10.2025",
      status: "approved" as const,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Панель родителя</h1>
          <p className="text-muted-foreground">Управление событиями ребёнка</p>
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
                  id="show-profile"
                  checked={showProfile}
                  onCheckedChange={(checked) => setShowProfile(checked as boolean)}
                />
                <Label htmlFor="show-profile">Показать профиль ребёнка</Label>
              </div>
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
                  id="show-schedule"
                  checked={showSchedule}
                  onCheckedChange={(checked) => setShowSchedule(checked as boolean)}
                />
                <Label htmlFor="show-schedule">Показать расписание</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="show-payments"
                  checked={showPayments}
                  onCheckedChange={(checked) => setShowPayments(checked as boolean)}
                />
                <Label htmlFor="show-payments">Показать оплату</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="show-documents"
                  checked={showDocuments}
                  onCheckedChange={(checked) => setShowDocuments(checked as boolean)}
                />
                <Label htmlFor="show-documents">Показать документы</Label>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {showProfile && (
        <Card>
          <CardHeader>
            <CardTitle>Профиль ребёнка</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                <AvatarImage src="" />
                <AvatarFallback>ИИ</AvatarFallback>
              </Avatar>
              <div>
                <h3 className="text-lg font-semibold">Иван Иванов</h3>
                <p className="text-sm text-muted-foreground">Ученик, 10 лет</p>
                <div className="flex gap-2 mt-2">
                  <Badge>Йога</Badge>
                  <Badge>Танцы</Badge>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {showStats && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <StatCard key={stat.title} {...stat} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {showSchedule && (
          <Card>
            <CardHeader>
              <CardTitle>Расписание событий</CardTitle>
              <CardDescription>Предстоящие и прошедшие события</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {childSchedule.map((schedule) => (
                  <div
                    key={schedule.id}
                    className={`rounded-lg border p-4 ${
                      schedule.status === "completed" ? "opacity-60" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="font-semibold">{schedule.title}</h4>
                        <div className="text-sm text-muted-foreground">
                          <ParticipantLink name={schedule.trainer} asText />
                        </div>
                        <div className="flex items-center gap-4 mt-2 text-sm">
                          <span>{schedule.date}</span>
                          <span>{schedule.time}</span>
                        </div>
                      </div>
                      <Badge variant={schedule.status === "upcoming" ? "default" : "secondary"}>
                        {schedule.status === "upcoming" ? "Предстоит" : "Завершено"}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <div className="space-y-6">
          {showPayments && (
            <PaymentForm
              amount={5000}
              description="Абонемент на 8 событий"
              onPaymentComplete={() => console.log("Payment completed")}
            />
          )}
          {showDocuments && (
            <DocumentUpload
              documents={documents}
              onUpload={(file) => console.log("Upload:", file)}
              onDelete={(id) => console.log("Delete:", id)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
