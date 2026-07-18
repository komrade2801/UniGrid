import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { loginSchema as sharedLoginSchema, emailSchema, loginIdentifierSchema } from "@shared/schema";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAuth } from "@/contexts/auth-context";
import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { Eye, EyeOff, AlertCircle } from "lucide-react";

type AuthTab = "login" | "email" | "phone";

/** Телефон обязательный для формы входа */
const phoneRequiredSchema = z
  .string()
  .min(1, "Введите телефон")
  .max(50, "Телефон не более 50 символов")
  .refine(
    (val) => /^\+?[0-9\s\-()]{10,20}$/.test(val) && val.replace(/\D/g, "").length >= 10,
    "Некорректный номер (минимум 10 цифр)"
  );

const baseFormSchema = z.object({
  identifier: loginIdentifierSchema,
  password: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
});

type LoginFormValues = z.infer<typeof baseFormSchema>;

function getIdentifierSchema(tab: AuthTab) {
  if (tab === "login") return sharedLoginSchema;
  if (tab === "email") return emailSchema;
  return phoneRequiredSchema;
}

const TAB_LABELS: Record<AuthTab, string> = {
  login: "Логин",
  email: "Email",
  phone: "Телефон",
};

const PLACEHOLDERS: Record<AuthTab, string> = {
  login: "Введите логин",
  email: "Введите email",
  phone: "Введите телефон",
};

/** Сообщение об ошибке входа для каждого таба (подставляется вместо общего ответа API) */
const LOGIN_ERROR_BY_TAB: Record<AuthTab, string> = {
  login: "Неверный логин или пароль",
  email: "Неверная почта или пароль",
  phone: "Неверный телефон или пароль",
};

const GENERIC_LOGIN_ERROR = "Неверный логин, email, телефон или пароль";

export function LoginForm() {
  const { login, isLoggingIn } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [authTab, setAuthTab] = useState<AuthTab>("login");

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(baseFormSchema),
    defaultValues: {
      identifier: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginFormValues) => {
    const identifierSchema = getIdentifierSchema(authTab);
    const parsed = identifierSchema.safeParse(data.identifier.trim());
    if (!parsed.success) {
      form.setError("identifier", { message: parsed.error.errors[0]?.message ?? "Некорректное значение" });
      return;
    }
    try {
      setError(null);
      await login(data.identifier.trim(), data.password);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Ошибка входа в систему");
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-gradient-to-br from-primary/5 via-background to-primary/10">
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md"
      >
        <Card className="shadow-2xl">
          <CardHeader className="space-y-3 pb-8">
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              className="flex flex-col items-center gap-3"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{
                  delay: 0.3,
                  type: "spring",
                  stiffness: 200,
                  damping: 15,
                }}
                className="flex h-12 w-12 items-center justify-center rounded-xl overflow-hidden shadow-lg flex-shrink-0"
              >
                <img src="/logo.png" alt="UniGrid" className="h-full w-full object-cover" />
              </motion.div>
              <div className="text-center">
                <CardTitle className="text-3xl font-bold text-foreground">UniGrid</CardTitle>
                <CardDescription className="text-sm mt-1">
                  Управление спортивным центром
                </CardDescription>
              </div>
            </motion.div>
            <Tabs
              value={authTab}
              onValueChange={(v) => {
                setAuthTab(v as AuthTab);
                setError(null);
                form.clearErrors("identifier");
              }}
              className="w-full"
            >
              <TabsList className="grid w-full grid-cols-3 mt-2">
                <TabsTrigger value="login">{TAB_LABELS.login}</TabsTrigger>
                <TabsTrigger value="email">{TAB_LABELS.email}</TabsTrigger>
                <TabsTrigger value="phone">{TAB_LABELS.phone}</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="pt-2">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.5, duration: 0.4 }}
                  className="space-y-4"
                >
                  <FormField
                    control={form.control}
                    name="identifier"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-base font-semibold">{TAB_LABELS[authTab]}</FormLabel>
                        <FormControl>
                          <Input
                            type={authTab === "email" ? "email" : "text"}
                            placeholder={PLACEHOLDERS[authTab]}
                            autoComplete={authTab === "email" ? "email" : authTab === "phone" ? "tel" : "username"}
                            className="h-12 text-base"
                            disabled={isLoggingIn}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-base font-semibold">Пароль</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showPassword ? "text" : "password"}
                              placeholder="Введите пароль"
                              className="h-12 text-base pr-12"
                              disabled={isLoggingIn}
                              {...field}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                              disabled={isLoggingIn}
                              tabIndex={-1}
                            >
                              {showPassword ? (
                                <EyeOff className="h-5 w-5" />
                              ) : (
                                <Eye className="h-5 w-5" />
                              )}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <AnimatePresence mode="wait">
                    {error && (
                      <motion.div
                        key="error-alert"
                        initial={{ opacity: 0, y: -10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Alert variant="destructive-filled">
                          <AlertCircle className="h-4 w-4" />
                          <AlertDescription className="ml-2">
                            {error === GENERIC_LOGIN_ERROR ? LOGIN_ERROR_BY_TAB[authTab] : error}
                          </AlertDescription>
                        </Alert>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.6, duration: 0.4 }}
                >
                  <Button
                    type="submit"
                    className="w-full h-12 text-base font-semibold"
                    disabled={isLoggingIn}
                    data-testid="button-login"
                  >
                    {isLoggingIn ? "Вход..." : "Войти в систему"}
                  </Button>
                </motion.div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
