import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { type Activity } from "@shared/schema";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { User, Mail, Phone, Calendar, BookOpen, Users as UsersIcon, Ruler, Weight, Snowflake } from "lucide-react";
import { SiTelegram, SiWhatsapp } from "react-icons/si";
import { ParticipantLink } from "@/components/participant-link";
import { useUser } from "@/contexts/user-context";
import { apiRequest, queryClient } from "@/lib/queryClient";

const WEEK_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const ROLE_MAP: Record<string, { role: string, name: string }> = {
  owner: { role: "administrator", name: "Иван Иванов" },
  admin: { role: "administrator", name: "Иван Иванов" },
  trainer: { role: "trainer", name: "Анна Смирнова" },
  parent: { role: "parent", name: "Родитель" },
  student: { role: "student", name: "Мария Петрова" },
};

export default function StudentProfile() {
  const [isEditing, setIsEditing] = useState(false);
  const [freezeDialogOpen, setFreezeDialogOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [freezeStart, setFreezeStart] = useState("");
  const [freezeEnd, setFreezeEnd] = useState("");
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { userRole } = useUser();
  
  // Получаем роль и имя участника для текущей роли пользователя
  const participantInfo = ROLE_MAP[userRole] || { role: "student", name: "Ученик" };
  const participantRole = participantInfo.role;
  const participantName = participantInfo.name;

  const { data: allGroupes = [], isLoading: isLoadingGroupes } = useQuery<Activity[]>({
    queryKey: ["/api/activities"],
  });

  // TODO: Фильтровать тренировки по роли участника через activity_assignments
  const relatedGroupes = allGroupes.filter((cls) => {
    // Временная заглушка - нужно будет получать через activity_assignments
    return true;
  });

  // TODO: remove mock data
  const studentData = {
    name: participantName,
    email: "ivan@example.com",
    phone: "+7 (495) 123-45-67",
    telegram: participantRole === "student" ? "maria_p" : participantRole === "trainer" ? "anna_yoga" : "ivan_admin",
    whatsapp: participantRole === "student" ? "79951234567" : participantRole === "trainer" ? "79991234567" : "79994567890",
    dateOfBirth: "15.03.2010",
    level: "Продвинутый",
    role: participantRole,
    height: "165",
    weight: "52",
    clothingSize: "M",
    shoeSize: "38",
  };

  const handleSave = () => {
    console.log("Save profile");
    toast({
      title: "Профиль обновлён",
      description: "Изменения успешно сохранены",
    });
    setIsEditing(false);
  };

  // Mutation для заморозки
  const freezeMutation = useMutation({
    mutationFn: async ({ classId, studentName, freezeStart, freezeEnd }: { classId: string, studentName: string, freezeStart: string, freezeEnd: string }) => {
      return await apiRequest("POST", `/api/classes/${classId}/freeze`, { studentName, freezeStart, freezeEnd });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/classes"] });
      toast({
        title: "Абонемент заморожен",
        description: `Заморозка с ${freezeStart} по ${freezeEnd}`,
      });
      setFreezeDialogOpen(false);
      setFreezeStart("");
      setFreezeEnd("");
    },
    onError: () => {
      toast({
        title: "Ошибка",
        description: "Не удалось заморозить абонемент",
        variant: "destructive",
      });
    },
  });

  // Mutation для разморозки
  const unfreezeMutation = useMutation({
    mutationFn: async ({ classId, studentName }: { classId: string, studentName: string }) => {
      return await apiRequest("DELETE", `/api/classes/${classId}/freeze/${studentName}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/classes"] });
      toast({
        title: "Абонемент разморожен",
        description: "События возобновлены",
      });
    },
    onError: () => {
      toast({
        title: "Ошибка",
        description: "Не удалось разморозить абонемент",
        variant: "destructive",
      });
    },
  });

  // TODO: Функция для проверки заморожен ли абонемент для текущего студента
  // Нужно получать через student_subscriptions
  const isGroupFrozen = (cls: Activity) => {
    // Временная заглушка
    return false;
  };

  const handleFreeze = () => {
    if (selectedGroup && freezeStart && freezeEnd) {
      freezeMutation.mutate({
        classId: selectedGroup.id,
        studentName: participantName,
        freezeStart,
        freezeEnd,
      });
    }
  };

  const handleUnfreeze = (cls: Activity) => {
    unfreezeMutation.mutate({
      classId: cls.id,
      studentName: participantName,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Мой профиль</h1>
          <p className="text-muted-foreground">Персональная информация и настройки</p>
        </div>
        {!isEditing ? (
          <Button onClick={() => setIsEditing(true)} data-testid="button-edit-profile">
            Редактировать
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setIsEditing(false)}>
              Отмена
            </Button>
            <Button onClick={handleSave} data-testid="button-save-profile">
              Сохранить
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Аватар</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4">
            <Avatar className="h-32 w-32">
              <AvatarFallback className="text-4xl">{studentData.name.slice(0, 2)}</AvatarFallback>
            </Avatar>
            <div className="text-center">
              <h3 className="font-semibold text-lg">{studentData.name}</h3>
              <Badge variant="default" className="mt-2">{studentData.level}</Badge>
            </div>
            {isEditing && (
              <Button variant="outline" size="sm" className="w-full">
                Изменить фото
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Личная информация</CardTitle>
            <CardDescription>Основные данные профиля</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Имя</Label>
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="name" defaultValue={studentData.name} data-testid="input-name" />
                  ) : (
                    <span>{studentData.name}</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="email" type="email" defaultValue={studentData.email} data-testid="input-email" />
                  ) : (
                    <span>{studentData.email}</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Телефон</Label>
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="phone" defaultValue={studentData.phone} data-testid="input-phone" />
                  ) : (
                    <a href={`tel:${studentData.phone}`} className="text-primary hover:underline">
                      {studentData.phone}
                    </a>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dob">Дата рождения</Label>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span>{studentData.dateOfBirth}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="space-y-2">
                <Label htmlFor="telegram">Telegram</Label>
                <div className="flex items-center gap-2">
                  <SiTelegram className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="telegram" defaultValue={studentData.telegram} placeholder="username" data-testid="input-telegram" />
                  ) : (
                    <a 
                      href={`https://t.me/${studentData.telegram}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      @{studentData.telegram}
                    </a>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="whatsapp">WhatsApp</Label>
                <div className="flex items-center gap-2">
                  <SiWhatsapp className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="whatsapp" defaultValue={studentData.whatsapp} placeholder="+7..." data-testid="input-whatsapp" />
                  ) : (
                    <a 
                      href={`https://wa.me/${studentData.whatsapp}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      {studentData.whatsapp}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {participantRole === "student" && (
        <Card>
          <CardHeader>
            <CardTitle>Физические характеристики</CardTitle>
            <CardDescription>Данные для подбора экипировки и формы</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label htmlFor="height">Рост (см)</Label>
                <div className="flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="height" type="number" defaultValue={studentData.height} data-testid="input-height" />
                  ) : (
                    <span>{studentData.height}</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="weight">Вес (кг)</Label>
                <div className="flex items-center gap-2">
                  <Weight className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="weight" type="number" defaultValue={studentData.weight} data-testid="input-weight" />
                  ) : (
                    <span>{studentData.weight}</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="clothing">Размер одежды</Label>
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="clothing" defaultValue={studentData.clothingSize} data-testid="input-clothing-size" />
                  ) : (
                    <span>{studentData.clothingSize}</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="shoe">Размер обуви</Label>
                <div className="flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-muted-foreground" />
                  {isEditing ? (
                    <Input id="shoe" type="number" defaultValue={studentData.shoeSize} data-testid="input-shoe-size" />
                  ) : (
                    <span>{studentData.shoeSize}</span>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Статистика</CardTitle>
          <CardDescription>Краткая информация о вашем прогрессе</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-lg border p-4 text-center">
              <p className="text-sm text-muted-foreground">Посещаемость</p>
              <p className="text-2xl font-bold mt-1">92%</p>
            </div>
            <div className="rounded-lg border p-4 text-center">
              <p className="text-sm text-muted-foreground">Посещено событий</p>
              <p className="text-2xl font-bold mt-1">65</p>
            </div>
            <div className="rounded-lg border p-4 text-center">
              <p className="text-sm text-muted-foreground">Уровень</p>
              <p className="text-2xl font-bold mt-1">{studentData.level}</p>
            </div>
            <div className="rounded-lg border p-4 text-center">
              <p className="text-sm text-muted-foreground">Достижения</p>
              <p className="text-2xl font-bold mt-1">3</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            {participantRole === "trainer" && "Веду события"}
            {participantRole === "administrator" && "Управляю событиями"}
            {participantRole === "student" && "Моя группа"}
            {participantRole === "parent" && "Группа ребёнка"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoadingGroupes ? (
            <div className="text-center py-8 text-muted-foreground">
              Загрузка...
            </div>
          ) : relatedGroupes.length === 0 ? (
            <p className="text-muted-foreground text-center py-8" data-testid="text-no-classes">
              Нет связанных событий
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {relatedGroupes.map((cls) => (
                <Card 
                  key={cls.id} 
                  className="hover-elevate cursor-pointer" 
                  data-testid={`class-card-${cls.id}`}
                  onClick={() => setLocation(`/activities/${cls.id}`)}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-lg">{cls.title}</CardTitle>
                          {isGroupFrozen(cls) && (
                            <Badge variant="secondary" className="gap-1" data-testid={`badge-frozen-${cls.id}`}>
                              <Snowflake className="h-3 w-3" />
                              Заморожен
                            </Badge>
                          )}
                        </div>
                        {cls.description && (
                          <p className="text-sm text-muted-foreground mt-1">{cls.description}</p>
                        )}
                      </div>
                      <div 
                        className="w-4 h-4 rounded-full flex-shrink-0" 
                        style={{ backgroundColor: cls.color }}
                      />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {/* TODO: Получить расписание через scheduleConfig */}
                    <div className="flex items-center gap-2 text-sm">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span>Расписание не указано</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <UsersIcon className="h-4 w-4 text-muted-foreground" />
                      <span>0 учеников</span>
                    </div>
                    {/* TODO: Получить тренеров через activity_assignments */}
                    {(participantRole === "student" || participantRole === "parent") && (
                      <div className="mt-3 pt-3 border-t" onClick={(e) => e.stopPropagation()}>
                        {isGroupFrozen(cls) ? (
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="w-full"
                            onClick={() => handleUnfreeze(cls)}
                            disabled={unfreezeMutation.isPending}
                            data-testid={`button-unfreeze-${cls.id}`}
                          >
                            <Snowflake className="h-4 w-4 mr-2" />
                            Разморозить абонемент
                          </Button>
                        ) : (
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="w-full"
                            onClick={() => {
                              setSelectedGroup(cls);
                              setFreezeDialogOpen(true);
                            }}
                            disabled={freezeMutation.isPending}
                            data-testid={`button-freeze-${cls.id}`}
                          >
                            <Snowflake className="h-4 w-4 mr-2" />
                            Заморозить абонемент
                          </Button>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={freezeDialogOpen} onOpenChange={setFreezeDialogOpen}>
        <DialogContent data-testid="dialog-freeze">
          <DialogHeader>
            <DialogTitle>Заморозка абонемента</DialogTitle>
            <DialogDescription>
              Выберите период заморозки для события "{selectedGroup?.title}"
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="freeze-start">Дата начала заморозки</Label>
              <Input
                id="freeze-start"
                type="date"
                value={freezeStart}
                onChange={(e) => setFreezeStart(e.target.value)}
                data-testid="input-freeze-start"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="freeze-end">Дата окончания заморозки</Label>
              <Input
                id="freeze-end"
                type="date"
                value={freezeEnd}
                onChange={(e) => setFreezeEnd(e.target.value)}
                data-testid="input-freeze-end"
              />
            </div>
          </div>
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => {
                setFreezeDialogOpen(false);
                setFreezeStart("");
                setFreezeEnd("");
              }}
            >
              Отмена
            </Button>
            <Button 
              onClick={handleFreeze}
              disabled={!freezeStart || !freezeEnd || freezeMutation.isPending}
              data-testid="button-confirm-freeze"
            >
              {freezeMutation.isPending ? "Сохранение..." : "Заморозить"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
