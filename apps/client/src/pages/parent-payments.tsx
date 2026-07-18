import { useEffect, useMemo, useState } from "react";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreditCard, DollarSign } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { client } from "@/lib/api";
import QRCode from "qrcode";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

export default function ParentPayments() {
  const [isPayDialogOpen, setIsPayDialogOpen] = useState(false);
  const { toast } = useToast();

  const [selectedStudentId, setSelectedStudentId] = useState<string | undefined>(undefined);
  const [paymentType, setPaymentType] = useState<"subscription" | "single" | "package">("subscription");
  const [paymentMethod, setPaymentMethod] = useState<"card" | "wallet" | "cash">("card");

  const [sbpQrDataUrl, setSbpQrDataUrl] = useState<string | null>(null);
  const [sbpPayUrl, setSbpPayUrl] = useState<string | null>(null);
  const [sbpExpiresAt, setSbpExpiresAt] = useState<string | null>(null);
  const [lastPaymentId, setLastPaymentId] = useState<string | null>(null);

  const amountRub = useMemo(() => {
    if (paymentType === "subscription") return 5000;
    if (paymentType === "single") return 500;
    return 3000;
  }, [paymentType]);

  const studentsQuery = useQuery({
    queryKey: ["payments", "parent", "students"],
    queryFn: async () => {
      const res = await client.api.payments.parent.students.$get();
      if (!res.ok) throw await res.json().catch(() => ({ error: "Ошибка загрузки учеников" }));
      return (await res.json()) as { students: Array<{ id: string; name: string }> };
    },
  });

  useEffect(() => {
    if (!selectedStudentId && studentsQuery.data?.students?.length) {
      setSelectedStudentId(studentsQuery.data.students[0].id);
    }
  }, [studentsQuery.data, selectedStudentId]);

  const overviewQuery = useQuery({
    queryKey: ["payments", "parent", "overview", selectedStudentId],
    enabled: Boolean(selectedStudentId),
    queryFn: async () => {
      const res = await client.api.payments.parent.overview.$get({
        query: selectedStudentId ? { studentId: selectedStudentId } : undefined,
      } as any);
      if (!res.ok) throw await res.json().catch(() => ({ error: "Ошибка загрузки платежей" }));
      return (await res.json()) as {
        stats: { balance: string; paidUntil: string | null; spent: string; upcoming: string };
        upcoming: Array<{ id: string; dueAt: string | null; category: string; amount: string; status: string }>;
        history: Array<{ id: string; createdAt: string; category: string; amount: string; status: string; method: string | null; dueAt: string | null }>;
      };
    },
  });

  const createIntentMutation = useMutation({
    mutationFn: async () => {
      const res = await client.api.payments.intents.$post({
        json: {
          studentId: selectedStudentId,
          paymentType,
          method: paymentMethod, // server maps card/wallet to SBP for now
          amount: amountRub,
          dueAt: paymentType === "subscription" ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : undefined,
          description:
            paymentType === "subscription"
              ? "Абонемент"
              : paymentType === "single"
                ? "Разовое занятие"
                : "Пакет занятий",
        },
      });
      if (!res.ok) throw await res.json().catch(() => ({ error: "Не удалось создать платёж" }));
      return (await res.json()) as {
        paymentId: string;
        status: string;
        amount: string;
        sbp: null | { payUrl: string; qrText: string; expiresAt: string };
      };
    },
    onSuccess: async (data) => {
      setLastPaymentId(data.paymentId);
      if (data.sbp?.qrText) {
        const url = await QRCode.toDataURL(data.sbp.qrText, { margin: 1, width: 256 });
        setSbpQrDataUrl(url);
        setSbpPayUrl(data.sbp.payUrl);
        setSbpExpiresAt(data.sbp.expiresAt);
      } else {
        setSbpQrDataUrl(null);
        setSbpPayUrl(null);
        setSbpExpiresAt(null);
      }

      toast({
        title: "Платёж создан",
        description: data.sbp ? "Покажите QR или откройте ссылку для оплаты (СБП)." : "Платёж создан.",
      });

      // Refresh lists
      await overviewQuery.refetch();
    },
  });

  const simulatePaymentMutation = useMutation({
    mutationFn: async (status: "completed" | "failed") => {
      if (!lastPaymentId) throw new Error("no_payment");
      const res = await client.api.payments.dev.simulate.$post({
        json: { paymentId: lastPaymentId, status },
      });
      if (!res.ok) throw await res.json().catch(() => ({ error: "Не удалось симулировать" }));
      return await res.json();
    },
    onSuccess: async (_data, status) => {
      toast({
        title: status === "completed" ? "Оплата симулирована" : "Ошибка оплаты симулирована",
        description: "Обновляем историю платежей…",
      });
      await overviewQuery.refetch();
    },
  });

  const columns = useMemo(() => {
    const statusMap: Record<string, { variant: "default" | "secondary" | "destructive"; label: string }> = {
      completed: { variant: "default", label: "Оплачено" },
      pending: { variant: "secondary", label: "В обработке" },
      failed: { variant: "destructive", label: "Ошибка" },
    };

    const categoryLabel: Record<string, string> = {
      subscription_sale: "Абонемент",
      single_visit_sale: "Занятие",
      package_sale: "Пакет занятий",
    };

    const methodLabel: Record<string, string> = {
      sbp: "Онлайн (СБП)",
      cash: "Наличные",
    };

    return [
      {
        key: "createdAt",
        label: "Дата",
        render: (item: any) => (item.createdAt ? format(new Date(item.createdAt), "dd.MM.yyyy", { locale: ru }) : "-"),
      },
      { key: "category", label: "Тип", render: (item: any) => categoryLabel[item.category] || item.category },
      { key: "amount", label: "Сумма", render: (item: any) => `₽ ${Number(item.amount || 0).toLocaleString("ru-RU")}` },
      { key: "method", label: "Способ оплаты", render: (item: any) => methodLabel[item.method] || item.method || "-" },
      {
        key: "status",
        label: "Статус",
        render: (item: any) => {
          const s = statusMap[item.status] || { variant: "secondary" as const, label: item.status };
          return <Badge variant={s.variant}>{s.label}</Badge>;
        },
      },
    ];
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Оплата и платежи</h1>
          <p className="text-muted-foreground">Управление платежами за занятия</p>
        </div>
        <div className="flex items-center gap-3">
          <Select value={selectedStudentId} onValueChange={(v) => setSelectedStudentId(v)} disabled={studentsQuery.isLoading}>
            <SelectTrigger className="w-[240px]" data-testid="select-student">
              <SelectValue placeholder="Выберите ученика" />
            </SelectTrigger>
            <SelectContent>
              {(studentsQuery.data?.students || []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Dialog
            open={isPayDialogOpen}
            onOpenChange={(open) => {
              setIsPayDialogOpen(open);
              if (!open) {
                setSbpQrDataUrl(null);
                setSbpPayUrl(null);
                setSbpExpiresAt(null);
                setLastPaymentId(null);
              }
            }}
          >
            <DialogTrigger asChild>
              <Button data-testid="button-make-payment">
                <CreditCard className="h-4 w-4 mr-2" />
                Оплатить
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>Оплата занятий</DialogTitle>
                <DialogDescription>Выберите тип оплаты и способ платежа</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="student">Ученик</Label>
                  <Select value={selectedStudentId} onValueChange={(v) => setSelectedStudentId(v)}>
                    <SelectTrigger id="student">
                      <SelectValue placeholder="Выберите ученика" />
                    </SelectTrigger>
                    <SelectContent>
                      {(studentsQuery.data?.students || []).map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              <div className="space-y-2">
                <Label htmlFor="payment-type">Тип оплаты</Label>
                <Select value={paymentType} onValueChange={(v: any) => setPaymentType(v)}>
                  <SelectTrigger id="payment-type" data-testid="select-payment-type">
                    <SelectValue placeholder="Выберите тип" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="subscription">Абонемент (₽5,000)</SelectItem>
                    <SelectItem value="single">Разовое занятие (₽500)</SelectItem>
                    <SelectItem value="package">Пакет занятий (₽3,000)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="payment-method">Способ оплаты</Label>
                <Select value={paymentMethod} onValueChange={(v: any) => setPaymentMethod(v)}>
                  <SelectTrigger id="payment-method" data-testid="select-payment-method">
                    <SelectValue placeholder="Выберите способ" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="card">Банковская карта</SelectItem>
                    <SelectItem value="wallet">Электронный кошелёк</SelectItem>
                    <SelectItem value="cash">Наличные</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="rounded-lg border p-4 bg-muted/50">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">К оплате:</span>
                  <span className="text-2xl font-bold">₽ {amountRub.toLocaleString("ru-RU")}</span>
                </div>
              </div>
              {(sbpQrDataUrl || sbpPayUrl) && (
                <div className="rounded-lg border p-4">
                  <div className="text-sm font-medium mb-2">Оплата онлайн (СБП)</div>
                  {sbpQrDataUrl && (
                    <div className="flex justify-center">
                      <img src={sbpQrDataUrl} alt="SBP QR" className="h-48 w-48" />
                    </div>
                  )}
                  {sbpPayUrl && (
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <a className="text-sm underline break-all" href={sbpPayUrl} target="_blank" rel="noreferrer">
                        Открыть ссылку оплаты
                      </a>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(sbpPayUrl);
                          toast({ title: "Ссылка скопирована" });
                        }}
                      >
                        Скопировать
                      </Button>
                    </div>
                  )}
                  {sbpExpiresAt && (
                    <div className="text-xs text-muted-foreground mt-2">
                      Действует до: {format(new Date(sbpExpiresAt), "dd.MM.yyyy HH:mm", { locale: ru })}
                    </div>
                  )}
                  {sbpPayUrl?.includes("sbp.example") && lastPaymentId && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => simulatePaymentMutation.mutate("completed")}
                        disabled={simulatePaymentMutation.isPending}
                      >
                        Симулировать успешную оплату
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => simulatePaymentMutation.mutate("failed")}
                        disabled={simulatePaymentMutation.isPending}
                      >
                        Симулировать ошибку
                      </Button>
                    </div>
                  )}
                </div>
              )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsPayDialogOpen(false)}>
                  Отмена
                </Button>
                <Button
                  onClick={() => createIntentMutation.mutate()}
                  disabled={!selectedStudentId || createIntentMutation.isPending}
                  data-testid="button-submit-payment"
                >
                  {createIntentMutation.isPending ? "Создание..." : "Оплатить"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Баланс</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-chart-2">
              ₽ {Number(overviewQuery.data?.stats.balance || 0).toLocaleString("ru-RU")}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {overviewQuery.data?.stats.paidUntil
                ? `Оплачено до ${format(new Date(overviewQuery.data.stats.paidUntil), "dd.MM.yyyy", { locale: ru })}`
                : "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Израсходовано</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">₽ {Number(overviewQuery.data?.stats.spent || 0).toLocaleString("ru-RU")}</div>
            <p className="text-xs text-muted-foreground mt-1">За последние 3 месяца (по оплатам)</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Предстоящие платежи</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">₽ {Number(overviewQuery.data?.stats.upcoming || 0).toLocaleString("ru-RU")}</div>
            <p className="text-xs text-muted-foreground mt-1">Сумма неоплаченных платежей</p>
          </CardContent>
        </Card>
      </div>

      {(overviewQuery.data?.upcoming?.length || 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Предстоящие платежи</CardTitle>
            <CardDescription>Платежи, требующие оплаты</CardDescription>
          </CardHeader>
          <CardContent>
            {(overviewQuery.data?.upcoming || []).map((payment) => (
              <div key={payment.id} className="flex items-center justify-between rounded-lg border p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                    <DollarSign className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-medium">
                      {payment.category === "subscription_sale"
                        ? "Абонемент"
                        : payment.category === "single_visit_sale"
                          ? "Занятие"
                          : "Пакет занятий"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {payment.dueAt ? `Оплатить до ${format(new Date(payment.dueAt), "dd.MM.yyyy", { locale: ru })}` : "—"}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-bold text-lg">₽ {Number(payment.amount || 0).toLocaleString("ru-RU")}</p>
                  <Badge variant="secondary">Не оплачено</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>История платежей</CardTitle>
          <CardDescription>Все совершённые платежи</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            data={(overviewQuery.data?.history as any) || []}
            columns={columns}
            onView={(item) => console.log("View payment", item)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
