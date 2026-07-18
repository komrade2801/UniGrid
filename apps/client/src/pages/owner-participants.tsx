import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { type ParticipantResponse } from "@/lib/api-participants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { 
  Form, 
  FormControl, 
  FormField, 
  FormItem, 
  FormLabel, 
  FormMessage 
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Mail, Phone, Trash2, Users, User } from "lucide-react";
import { SiTelegram, SiWhatsapp } from "react-icons/si";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Link } from "wouter";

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

export default function OwnerOrganizationMembers() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedParticipant, setSelectedParticipant] = useState<ParticipantResponse | null>(null);
  const { toast } = useToast();

  const { data: participants = [], isLoading } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: async () => {
      const { getParticipants } = await import("@/lib/api-participants");
      return getParticipants();
    },
  });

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
      setIsDialogOpen(false);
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

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: ParticipantFormData }) =>
      apiRequest(`/api/participants/${id}`, { method: "PUT", body: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
      toast({
        title: "Успешно",
        description: "Участник успешно обновлен",
      });
      setIsDialogOpen(false);
      setSelectedParticipant(null);
      form.reset();
    },
    onError: () => {
      toast({
        title: "Ошибка",
        description: "Не удалось обновить участника",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/participants/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
      toast({
        title: "Успешно",
        description: "Участник успешно удален",
      });
      setIsDialogOpen(false);
      setSelectedParticipant(null);
      form.reset();
    },
    onError: () => {
      toast({
        title: "Ошибка",
        description: "Не удалось удалить участника",
        variant: "destructive",
      });
    },
  });

  const handleOpenDialog = (participant?: ParticipantResponse) => {
    if (participant) {
      setSelectedParticipant(participant);
      // Мок: используем временное преобразование до готовности полного API
      // В реальном API participant будет иметь правильную структуру
      const participantName = (participant as any).name || (participant as any).fullName || "";
      form.reset({
        name: participantName,
        role: (participant.role || "student") as "trainer" | "administrator" | "student" | "parent",
        email: participant.email ?? "",
        phone: participant.phone ?? "",
        telegram: participant.telegram ?? "",
        whatsapp: participant.whatsapp ?? "",
        bio: participant.bio ?? "",
      });
    } else {
      setSelectedParticipant(null);
      form.reset({
        name: "",
        role: "student",
        email: "",
        phone: "",
        telegram: "",
        whatsapp: "",
        bio: "",
      });
    }
    setIsDialogOpen(true);
  };

  const handleSubmit = (data: ParticipantFormData) => {
    if (selectedParticipant) {
      updateMutation.mutate({ id: selectedParticipant.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleDelete = () => {
    if (selectedParticipant) {
      deleteMutation.mutate(selectedParticipant.id);
    }
  };

  const getInitials = (name: string) => {
    const parts = name.split(" ");
    return parts.map(p => p[0]).join("").slice(0, 2).toUpperCase();
  };

  const groupedOrganizationMembers = {
    trainer: participants.filter(p => p.role === "trainer"),
    administrator: participants.filter(p => p.role === "administrator"),
    student: participants.filter(p => p.role === "student"),
    parent: participants.filter(p => p.role === "parent"),
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2">Участники</h1>
          <p className="text-muted-foreground">Управление участниками клуба</p>
        </div>
        <Button onClick={() => handleOpenDialog()} data-testid="button-create-participant">
          <Plus className="h-4 w-4" />
          Добавить участника
        </Button>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {selectedParticipant ? "Редактировать участника" : "Новый участник"}
              </DialogTitle>
            </DialogHeader>

            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 px-1">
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
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger data-testid="select-participant-role">
                            <SelectValue placeholder="Выберите роль" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="trainer">Тренер</SelectItem>
                          <SelectItem value="administrator">Администратор</SelectItem>
                          <SelectItem value="student">Ученик</SelectItem>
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
                        <Input type="email" {...field} value={field.value || ""} data-testid="input-participant-email" />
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

                <FormField
                  control={form.control}
                  name="telegram"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Telegram</FormLabel>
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
                      <FormLabel>WhatsApp</FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value || ""} placeholder="+7XXXXXXXXXX" data-testid="input-participant-whatsapp" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="bio"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Описание</FormLabel>
                      <FormControl>
                        <Textarea 
                          {...field} 
                          value={field.value || ""}
                          rows={3}
                          data-testid="input-participant-bio"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="flex justify-between pt-4 border-t">
                  {selectedParticipant && (
                    <Button 
                      type="button" 
                      variant="destructive" 
                      onClick={handleDelete}
                      data-testid="button-delete-participant"
                    >
                      <Trash2 className="h-4 w-4" />
                      Удалить
                    </Button>
                  )}
                  <div className="flex gap-2 ml-auto">
                    <Button 
                      type="button" 
                      variant="outline" 
                      onClick={() => setIsDialogOpen(false)}
                      data-testid="button-cancel"
                    >
                      Отмена
                    </Button>
                    <Button 
                      type="submit" 
                      disabled={createMutation.isPending || updateMutation.isPending}
                      data-testid="button-save-participant"
                    >
                      {createMutation.isPending || updateMutation.isPending ? "Сохранение..." : "Сохранить"}
                    </Button>
                  </div>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="space-y-6">
          {[1, 2, 3].map(i => (
            <div key={i}>
              <Skeleton className="h-8 w-32 mb-4" />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map(j => (
                  <Skeleton key={j} className="h-32" />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {Object.entries(groupedOrganizationMembers).map(([role, roleOrganizationMembers]) => (
            roleOrganizationMembers.length > 0 && (
              <div key={role}>
                <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  {ROLE_LABELS[role]} ({roleOrganizationMembers.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {roleOrganizationMembers.map((participant) => (
                    <Card 
                      key={participant.id} 
                      className="hover-elevate"
                      data-testid={`card-participant-${participant.id}`}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-start gap-3">
                          <Avatar>
                            <AvatarFallback>
                              {getInitials(participant.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <Link href={`/participants/${participant.id}`}>
                              <CardTitle className="text-lg hover:underline cursor-pointer truncate">
                                {participant.name}
                              </CardTitle>
                            </Link>
                            <Badge variant="secondary" className="mt-1">
                              <User className="h-3 w-3 mr-1" />
                              {ROLE_LABELS[participant.role]}
                            </Badge>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {participant.bio && (
                          <p className="text-sm text-muted-foreground line-clamp-2">
                            {participant.bio}
                          </p>
                        )}
                        {participant.email && (
                          <div className="flex items-center gap-2 text-sm">
                            <Mail className="h-3 w-3 text-muted-foreground" />
                            <span className="truncate">{participant.email}</span>
                          </div>
                        )}
                        {participant.phone && (
                          <div className="flex items-center gap-2 text-sm">
                            <Phone className="h-3 w-3 text-muted-foreground" />
                            <span>{participant.phone}</span>
                          </div>
                        )}
                        {participant.telegram && (
                          <div className="flex items-center gap-2 text-sm">
                            <SiTelegram className="h-3 w-3 text-muted-foreground" />
                            <a 
                              href={`https://t.me/${participant.telegram}`} 
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline"
                              onClick={(e) => e.stopPropagation()}
                            >
                              @{participant.telegram}
                            </a>
                          </div>
                        )}
                        {participant.whatsapp && (
                          <div className="flex items-center gap-2 text-sm">
                            <SiWhatsapp className="h-3 w-3 text-muted-foreground" />
                            <a 
                              href={`https://wa.me/${participant.whatsapp.replace(/[^0-9]/g, '')}`} 
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {participant.whatsapp}
                            </a>
                          </div>
                        )}
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="w-full mt-2"
                          onClick={() => handleOpenDialog(participant)}
                          data-testid={`button-edit-${participant.id}`}
                        >
                          Редактировать
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )
          ))}

          {participants.length === 0 && (
            <Card className="p-12 text-center">
              <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">Нет участников</h3>
              <p className="text-muted-foreground mb-4">
                Добавьте первого участника, чтобы начать
              </p>
              <Button onClick={() => handleOpenDialog()} data-testid="button-create-first-participant">
                <Plus className="h-4 w-4" />
                Добавить участника
              </Button>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
