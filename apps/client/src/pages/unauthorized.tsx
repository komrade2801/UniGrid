import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ShieldAlert, Home, ArrowLeft } from "lucide-react";

/**
 * Страница "Доступ запрещен"
 * Отображается когда пользователь пытается получить доступ к ресурсу,
 * на который у него нет разрешения
 */
export default function Unauthorized() {
  const [, setLocation] = useLocation();

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
            <ShieldAlert className="h-8 w-8 text-destructive" />
          </div>
          <CardTitle className="text-2xl">Доступ запрещен</CardTitle>
          <CardDescription className="text-base">
            У вас недостаточно прав для просмотра этой страницы
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-center text-sm text-muted-foreground">
            Если вы считаете, что это ошибка, обратитесь к администратору вашей
            организации для получения необходимых разрешений.
          </p>
          <div className="flex flex-col gap-2">
            <Button
              onClick={() => setLocation("/calendar")}
              className="w-full"
              data-testid="button-go-home"
            >
              <Home className="mr-2 h-4 w-4" />
              На главную
            </Button>
            <Button
              onClick={() => window.history.back()}
              variant="outline"
              className="w-full"
              data-testid="button-go-back"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Вернуться назад
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

