import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { 
  Form, 
  FormControl, 
  FormField, 
  FormItem, 
  FormLabel, 
  FormMessage 
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "lucide-react";
import { SiTelegram } from "react-icons/si";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import {
  getRolesPublic,
  publicRegister,
  type Role,
} from "@/lib/api-participants";
import {
  publicRegistrationFormSchema,
  transformPublicRegistrationToAPI,
  type PublicRegistrationFormData,
  type CreateUserFormData,
} from "@/lib/user-schemas";

export default function PublicRegistration() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [hasInteractedWithConfirmPassword, setHasInteractedWithConfirmPassword] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data: roles = [] } = useQuery<Role[]>({
    queryKey: ["/api/roles/public"],
    queryFn: getRolesPublic,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Получаем параметры из URL
  const urlParams = useMemo(() => {
    const searchParams = new URLSearchParams(window.location.search);
    return {
      organizationId: searchParams.get('organizationId'),
      roleId: searchParams.get('roleId'),
    };
  }, []);

  // Получаем роль по умолчанию (Student) для публичной регистрации
  const defaultRole = useMemo(() => {
    if (urlParams.roleId) {
      return roles.find(r => r.id === urlParams.roleId);
    }
    
    return roles.find(r => r.name === "Student");
  }, [roles, urlParams.roleId]);

  // Форма для публичной регистрации
  const form = useForm<PublicRegistrationFormData>({
    resolver: zodResolver(publicRegistrationFormSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      login: "",
      password: "",
      confirmPassword: "",
      email: "",
      phone: "",
      telegram: "",
    },
  });

  // Отслеживаем значения паролей для динамической проверки
  const publicPassword = form.watch("password");
  const publicConfirmPassword = form.watch("confirmPassword");

  const createMutation = useMutation({
    mutationFn: publicRegister,
    onSuccess: () => {
      // Инвалидируем все запросы, связанные с участниками
      queryClient.invalidateQueries({ queryKey: ["/api/participants"] });
      queryClient.invalidateQueries({ 
        predicate: (query) => query.queryKey[0] === "/api/participants"
      });
      
      toast({
        title: "Регистрация завершена",
        description: "Ваш аккаунт успешно создан. Теперь вы можете войти в систему.",
      });
      
      // Перенаправляем на страницу входа
      setTimeout(() => {
        setLocation("/");
      }, 2000);
    },
    onError: (error: any) => {
      let errorMessage = "Не удалось завершить регистрацию";
      
      if (error?.response?.data?.error) {
        errorMessage = error.response.data.error;
      } else if (error?.data?.error) {
        errorMessage = error.data.error;
      } else if (error?.message) {
        errorMessage = error.message;
      }
      
      // Специальные сообщения для публичной формы
      if (errorMessage.includes("логин")) {
        errorMessage = "Этот логин уже занят. Выберите другой.";
      }
      
      toast({
        title: "Ошибка",
        description: errorMessage,
        variant: "destructive",
      });
    },
  });

  // Обработчик отправки публичной формы
  const handleSubmit = async (data: PublicRegistrationFormData) => {
    if (!defaultRole) {
      toast({
        title: "Ошибка",
        description: "Не удалось определить роль по умолчанию",
        variant: "destructive",
      });
      return;
    }

    if (!urlParams.organizationId) {
      toast({
        title: "Ошибка",
        description: "Не указана организация для регистрации",
        variant: "destructive",
      });
      return;
    }

    try {
      const apiData = transformPublicRegistrationToAPI(data, defaultRole.id, urlParams.organizationId);
      // Добавляем confirmPassword и organizationId для передачи в API
      const createData: CreateUserFormData & { organizationId: string } = {
        ...apiData,
        confirmPassword: data.confirmPassword,
        organizationId: urlParams.organizationId,
      } as CreateUserFormData & { organizationId: string };
      await createMutation.mutateAsync(createData);
    } catch (error) {
      // Ошибка уже обработана в createMutation
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-2xl">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Имя <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="Иван" data-testid="input-first-name" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Фамилия <span className="text-destructive">*</span></FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="Иванов" data-testid="input-last-name" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="login"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Логин <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input 
                        {...field} 
                        placeholder="Уникальный логин для входа"
                        data-testid="input-public-login"
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground mt-1">
                      Логин может содержать только буквы, цифры и подчеркивание (3-50 символов)
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Пароль <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input 
                          type={showPassword ? "text" : "password"} 
                          {...field} 
                          placeholder="Минимум 8 символов"
                          data-testid="input-public-password"
                          className="pr-10"
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          tabIndex={-1}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </FormControl>
                    <p className="text-xs text-muted-foreground mt-1">
                      Пароль должен содержать минимум 8 символов
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Подтвердите пароль <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input 
                          type={showConfirmPassword ? "text" : "password"} 
                          {...field} 
                          placeholder="Повторите пароль"
                          data-testid="input-public-confirm-password"
                          className="pr-10"
                          autoComplete="new-password"
                          onChange={(e) => {
                            field.onChange(e);
                            setHasInteractedWithConfirmPassword(true);
                          }}
                          onBlur={field.onBlur}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          tabIndex={-1}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </FormControl>
                    {hasInteractedWithConfirmPassword && publicPassword !== publicConfirmPassword && (
                      <p className="text-sm text-destructive mt-1">
                        Пароли не совпадают
                      </p>
                    )}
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
                      <Input 
                        type="email" 
                        {...field} 
                        value={field.value || ""}
                        placeholder="ivan@example.com"
                        data-testid="input-public-email"
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground mt-1">
                      Укажите хотя бы один способ связи (email, телефон или Telegram)
                    </p>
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
                      <Input {...field} value={field.value || ""} placeholder="+7 (999) 123-45-67" data-testid="input-public-phone" />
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
                    <FormLabel className="flex items-center gap-2">
                      <SiTelegram className="h-4 w-4" />
                      Telegram
                    </FormLabel>
                    <FormControl>
                      <Input 
                        {...field} 
                        value={field.value || ""} 
                        placeholder="username"
                        data-testid="input-public-telegram"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="pt-4">
                <Button 
                  type="submit" 
                  disabled={createMutation.isPending}
                  className="w-full"
                  data-testid="button-submit-registration"
                >
                  {createMutation.isPending ? "Регистрация..." : "Зарегистрироваться"}
                </Button>
              </div>
          </form>
        </Form>
      </div>
    </div>
  );
}
