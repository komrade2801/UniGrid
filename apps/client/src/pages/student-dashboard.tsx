import { useState } from "react";
import { StatCard } from "@/components/stat-card";
import { Calendar, TrendingUp, Trophy, Settings } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ParticipantLink } from "@/components/participant-link";
import { useQuery } from "@tanstack/react-query";
import type { Group } from "@shared/schema";
import { useLocation } from "wouter";

export default function StudentDashboard() {
  const [, setLocation] = useLocation();
  const [showProfile, setShowProfile] = useState(true);
  const [showStats, setShowStats] = useState(true);
  const [showSchedule, setShowSchedule] = useState(true);
  const [showAchievements, setShowAchievements] = useState(true);
  
  const { data: classes = [] } = useQuery<Group[]>({
    queryKey: ["/api/classes"],
  });
  
  // TODO: remove mock data
  const stats = [
    { title: "Событий в месяц", value: "12", icon: Calendar },
    { title: "Моя посещаемость", value: "92%", icon: TrendingUp },
    { title: "Достижений", value: "5", icon: Trophy },
  ];

  const mySchedule = [
    { id: "1", title: "Йога", time: "10:00 - 11:30", date: "15.10.2025", trainer: "Анна Смирнова", location: "Зал А" },
    { id: "2", title: "Танцы", time: "14:00 - 15:30", date: "16.10.2025", trainer: "Дмитрий Козлов", location: "Зал Б" },
    { id: "3", title: "Йога", time: "10:00 - 11:30", date: "17.10.2025", trainer: "Анна Смирнова", location: "Зал А" },
  ];

  const achievements = [
    { id: "1", title: "Первое событие", description: "Посетили первое событие", date: "01.09.2025" },
    { id: "2", title: "Месяц активности", description: "Посещали события каждую неделю", date: "01.10.2025" },
    { id: "3", title: "Отличная посещаемость", description: "Посещаемость выше 90%", date: "10.10.2025" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Моя панель</h1>
          <p className="text-muted-foreground">События и статистика</p>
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
                <Label htmlFor="show-profile">Показать профиль</Label>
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
                  id="show-achievements"
                  checked={showAchievements}
                  onCheckedChange={(checked) => setShowAchievements(checked as boolean)}
                />
                <Label htmlFor="show-achievements">Показать достижения</Label>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {showProfile && (
        <Card>
          <CardHeader>
            <CardTitle>Мой профиль</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                <AvatarImage src="" />
                <AvatarFallback>ИИ</AvatarFallback>
              </Avatar>
              <div>
                <h3 className="text-lg font-semibold">Иван Иванов</h3>
                <p className="text-sm text-muted-foreground">Ученик</p>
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {stats.map((stat) => (
            <StatCard key={stat.title} {...stat} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {showSchedule && (
          <Card>
            <CardHeader>
              <CardTitle>Моё расписание</CardTitle>
              <CardDescription>Предстоящие события</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {mySchedule.map((schedule) => (
                  <div key={schedule.id} className="rounded-lg border p-4">
                    <h4 className="font-semibold">{schedule.title}</h4>
                    <div className="text-sm text-muted-foreground">
                      <ParticipantLink name={schedule.trainer} asText />
                    </div>
                    <div className="flex items-center gap-4 mt-2 text-sm">
                      <span>{schedule.date}</span>
                      <span>{schedule.time}</span>
                      <span className="text-muted-foreground">{schedule.location}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {showAchievements && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Мои достижения</CardTitle>
                <CardDescription>Прогресс и награды</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {achievements.map((achievement) => (
                    <div key={achievement.id} className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                        <Trophy className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1">
                        <h4 className="font-semibold text-sm">{achievement.title}</h4>
                        <p className="text-sm text-muted-foreground">{achievement.description}</p>
                        <p className="text-xs text-muted-foreground mt-1">{achievement.date}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Прогресс посещаемости</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">Октябрь 2025</span>
                    <span className="text-sm text-muted-foreground">92%</span>
                  </div>
                  <Progress value={92} />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">Сентябрь 2025</span>
                    <span className="text-sm text-muted-foreground">88%</span>
                  </div>
                  <Progress value={88} />
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
