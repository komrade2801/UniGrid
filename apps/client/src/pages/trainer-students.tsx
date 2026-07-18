import { useState, useMemo } from "react";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { Search, Plus } from "lucide-react";
import { SiTelegram, SiWhatsapp } from "react-icons/si";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { OrganizationMemberLink } from "@/components/participant-link";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { Activity } from "@shared/schema";
import type { ParticipantResponse } from "@/lib/api-participants";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useToast } from "@/hooks/use-toast";

const ROLE_LABELS: Record<string, string> = {
  trainer: "Тренер",
  administrator: "Администратор",
  student: "Ученик",
  parent: "Родитель",
};

// Мок-схема для формы участника (используется до готовности полного API)
const participantFormSchema = z.object({
  name: z.string().min(1, "Имя обязательно"),
  role: z.enum(["trainer", "administrator", "student", "parent"]),
  email: z.string().email("Некорректный email").optional().or(z.literal("")),
  phone: z.string().optional(),
  telegram: z.string().optional(),
  whatsapp: z.string().optional(),
  bio: z.string().optional(),
});

type ParticipantFormData = z.infer<typeof participantFormSchema>;

export default function TrainerStudents() {
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [classFilter, setGroupFilter] = useState<string>("all");
  const [selectedStudent, setSelectedStudent] = useState<ParticipantResponse | null>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const { toast } = useToast();

  const { data: participants = [], isLoading } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: async () => {
      const { getParticipants } = await import("@/lib/api-participants");
      return getParticipants();
    },
  });

  const { data: classes = [] } = useQuery<Activity[]>({
    queryKey: ["/api/activities"],
  });

  const filteredOrganizationMembers = useMemo(() => {
    let filtered = participants.filter(p => p.role === "student");

    if (classFilter !== "all") {
      const selectedGroup = classes.find(c => c.id === classFilter);
      if (selectedGroup) {
        // Мок: students пока не реализован в типе Group, используем временную проверку
        const groupStudents = (selectedGroup as any).students || [];
        filtered = filtered.filter(p => groupStudents.includes(p.fullName));
      }
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(p =>
        p.fullName.toLowerCase().includes(query) ||
        (p.email?.toLowerCase() || '').includes(query)
      );
    }

    return filtered;
  }, [participants, classFilter, searchQuery, classes]);

  const form = useForm<ParticipantFormData>({
    resolver: zodResolver(participantFormSchema),
    defaultValues: {
      name: "",
      role: "student",
      email: "",
      phone: "",
      telegram: "",
      whatsapp: "",
      bio: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: ParticipantFormData) => {
      // Мок: используем старый формат до готовности полного API
      const { apiRequest } = await import("@/lib/queryClient");
      return apiRequest("/api/participants", { method: "POST", body: data });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
      toast({
        title: "Успешно",
        description: "Участник успешно создан",
      });
      setIsCreateDialogOpen(false);
      form.reset();
    },
    onError: () => {
      toast({
        title: "Ошибка",
        description: "Не удалось создать участника",
        variant: "destructive",
      });
    },
  });

  const getPaymentStatusBadge = (status: string | null | undefined) => {
    switch (status) {
      case "paid":
        return <Badge variant="default">Оплачено</Badge>;
      case "unpaid":
        return <Badge variant="destructive">Не оплачено</Badge>;
      case "overdue":
        return <Badge variant="destructive">Просрочено</Badge>;
      case "partial":
        return <Badge variant="outline">Частично</Badge>;
      default:
        return <Badge variant="default">Оплачено</Badge>;
    }
  };

  const columns = [
    {
      key: "name",
      label: "Ученик",
      render: (item: ParticipantResponse) => (
        <div className="flex items-center gap-2">
          <Avatar className="h-8 w-8">
            <AvatarFallback>{item.name.slice(0, 2)}</AvatarFallback>
          </Avatar>
          <div>
            <div className="font-medium">
              <OrganizationMemberLink name={item.name} asText />
            </div>
            <div className="text-xs text-muted-foreground">{item.email || "-"}</div>
          </div>
        </div>
      ),
    },
    {
      key: "paymentStatus",
      label: "Статус оплаты",
      // Мок: paymentStatus пока не реализован в API
      render: (item: ParticipantResponse) => getPaymentStatusBadge((item as any).paymentStatus || "unpaid"),
    },
    { key: "phone", label: "Телефон", render: (item: ParticipantResponse) => item.phone || "-" },
    { key: "bio", label: "Описание", render: (item: ParticipantResponse) => item.bio || "-" },
  ];

  const handleViewStudent = (student: any) => {
    setSelectedStudent(student);
    setIsViewDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Мои ученики</h1>
          <p className="text-muted-foreground">Список учеников и их статусы оплаты</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Поиск пользователей..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-search-participants"
          />
        </div>
        <Select value={classFilter} onValueChange={setGroupFilter}>
          <SelectTrigger className="w-[200px]" data-testid="select-class-filter">
            <SelectValue placeholder="Группа" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все группы</SelectItem>
            {classes.map(cls => (
              <SelectItem key={cls.id} value={cls.id}>{cls.name || ""}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Список учеников ({filteredOrganizationMembers.length})</CardTitle>
          <CardDescription>Ученики с информацией об оплате</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
          ) : (
            <DataTable
              data={filteredOrganizationMembers}
              columns={columns}
              onView={handleViewStudent}
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Добавить участника</DialogTitle>
            <DialogDescription>Создание нового участника</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit((data) => createMutation.mutate(data))} className="space-y-4 px-1">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Имя</FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-participant-name" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Роль</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger data-testid="select-participant-role">
                          <SelectValue placeholder="Выберите роль" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="student">Ученик</SelectItem>
                        <SelectItem value="trainer">Тренер</SelectItem>
                        <SelectItem value="administrator">Администратор</SelectItem>
                        <SelectItem value="parent">Родитель</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ""} data-testid="input-participant-email" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Телефон</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ""} data-testid="input-participant-phone" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="telegram"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="flex items-center gap-2">
                        <SiTelegram className="h-4 w-4" />
                        Telegram
                      </FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value || ""} placeholder="username" data-testid="input-participant-telegram" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="whatsapp"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="flex items-center gap-2">
                        <SiWhatsapp className="h-4 w-4" />
                        WhatsApp
                      </FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value || ""} placeholder="+7..." data-testid="input-participant-whatsapp" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending} data-testid="button-submit-participant">
                  Создать
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Профиль участника</DialogTitle>
            <DialogDescription>
              {selectedStudent?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="flex items-center gap-3">
              <Avatar className="h-16 w-16">
                <AvatarFallback className="text-lg">{selectedStudent?.name.slice(0, 2)}</AvatarFallback>
              </Avatar>
              <div>
                <h3 className="font-semibold text-lg">{selectedStudent?.name}</h3>
                <p className="text-sm text-muted-foreground">{selectedStudent?.email || "-"}</p>
                <Badge variant="default" className="mt-1">{ROLE_LABELS[selectedStudent?.role || ""] || selectedStudent?.role}</Badge>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Контактная информация</Label>
              <div className="text-sm space-y-2">
                {selectedStudent?.phone && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Телефон:</span>
                    <a href={`tel:${selectedStudent.phone}`} className="text-primary hover:underline">
                      {selectedStudent.phone}
                    </a>
                  </div>
                )}
                {selectedStudent?.telegram && (
                  <div className="flex items-center gap-2">
                    <SiTelegram className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`https://t.me/${selectedStudent.telegram}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      @{selectedStudent.telegram}
                    </a>
                  </div>
                )}
                {selectedStudent?.whatsapp && (
                  <div className="flex items-center gap-2">
                    <SiWhatsapp className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`https://wa.me/${selectedStudent.whatsapp.replace(/[^0-9]/g, '')}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      {selectedStudent.whatsapp}
                    </a>
                  </div>
                )}
                {selectedStudent?.bio && (
                  <p><span className="text-muted-foreground">Описание:</span> {selectedStudent.bio}</p>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsViewDialogOpen(false)}>
              Закрыть
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
