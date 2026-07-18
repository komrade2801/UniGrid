import { useMemo, useState } from "react";
import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { DollarSign, TrendingUp, CreditCard, Clock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ParticipantLink } from "@/components/participant-link";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { client } from "@/lib/api";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

export default function AdminPayments() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tab, setTab] = useState<"all" | "subscriptions" | "classes" | "packages">("all");
  const [periodKey, setPeriodKey] = useState("current");

  const period = useMemo(() => {
    const now = new Date();
    const options = [
      { key: "current", label: format(now, "LLLL yyyy", { locale: ru }), month: now.getUTCMonth() + 1, year: now.getUTCFullYear() },
      ...Array.from({ length: 2 }, (_, i) => {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (i + 1), 1));
        return { key: `m${i + 1}`, label: format(d, "LLLL yyyy", { locale: ru }), month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
      }),
    ];
    const selected = options.find((o) => o.key === periodKey) || options[0];
    return { options, selected };
  }, [periodKey]);

  const paymentsQuery = useQuery({
    queryKey: ["payments", "admin", tab, statusFilter, searchQuery, period.selected.month, period.selected.year],
    queryFn: async () => {
      const res = await client.api.payments.admin.$get({
        query: {
          tab,
          status: statusFilter,
          q: searchQuery || undefined,
          month: String(period.selected.month),
          year: String(period.selected.year),
        },
      } as any);
      if (!res.ok) throw await res.json().catch(() => ({ error: "Ошибка загрузки платежей" }));
      return (await res.json()) as {
        period: { month: number; year: number };
        stats: { revenueDay: string; revenueMonth: string; successful: number; overdue: number; pending: number };
        items: Array<{
          id: string;
          createdAt: string;
          studentName: string | null;
          studentId: string | null;
          category: string;
          amount: string;
          method: string | null;
          status: string;
        }>;
      };
    },
  });

  const stats = useMemo(() => {
    const s = paymentsQuery.data?.stats;
    return [
      { title: "Доход за день", value: `₽ ${Number(s?.revenueDay || 0).toLocaleString("ru-RU")}`, icon: DollarSign },
      { title: "Доход за месяц", value: `₽ ${Number(s?.revenueMonth || 0).toLocaleString("ru-RU")}`, icon: TrendingUp },
      { title: "Успешных оплат", value: String(s?.successful ?? 0), icon: CreditCard },
      { title: "В обработке", value: String(s?.pending ?? 0), icon: Clock },
    ];
  }, [paymentsQuery.data]);

  const paymentColumns = useMemo(() => {
    const categoryLabel: Record<string, string> = {
      subscription_sale: "Абонемент",
      single_visit_sale: "Занятие",
      package_sale: "Пакет занятий",
    };
    const methodLabel: Record<string, string> = {
      sbp: "Онлайн (СБП)",
      cash: "Наличные",
    };
    const statusMap: Record<string, { variant: "default" | "secondary" | "destructive"; label: string }> = {
      completed: { variant: "default", label: "Завершено" },
      pending: { variant: "secondary", label: "В обработке" },
      failed: { variant: "destructive", label: "Просрочено" },
    };

    return [
      { key: "createdAt", label: "Дата", render: (item: any) => format(new Date(item.createdAt), "dd.MM.yyyy", { locale: ru }) },
      {
        key: "studentName",
        label: "Ученик",
        render: (item: any) => <ParticipantLink name={item.studentName || "—"} asText />,
      },
      { key: "category", label: "Тип оплаты", render: (item: any) => categoryLabel[item.category] || item.category },
      { key: "amount", label: "Сумма", render: (item: any) => `₽ ${Number(item.amount || 0).toLocaleString("ru-RU")}` },
      { key: "method", label: "Метод оплаты", render: (item: any) => methodLabel[item.method] || item.method || "-" },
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

  const downloadExport = async () => {
    const res = await client.api.payments.export.$get({
      query: {
        tab,
        status: statusFilter,
        q: searchQuery || undefined,
        month: String(period.selected.month),
        year: String(period.selected.year),
      },
    } as any);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payments_${period.selected.year}-${String(period.selected.month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Оплаты</h1>
          <p className="text-muted-foreground">Управление платежами и транзакциями</p>
        </div>
        <Select value={periodKey} onValueChange={setPeriodKey}>
          <SelectTrigger className="w-[220px]" data-testid="select-period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {period.options.map((o) => (
              <SelectItem key={o.key} value={o.key}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <StatCard key={stat.title} {...stat} />
        ))}
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as any)} className="space-y-4">
        <TabsList>
          <TabsTrigger value="all" data-testid="tab-all-payments">Все оплаты</TabsTrigger>
          <TabsTrigger value="subscriptions" data-testid="tab-subscriptions">Абонементы</TabsTrigger>
          <TabsTrigger value="classes" data-testid="tab-classes">Занятия</TabsTrigger>
          <TabsTrigger value="packages" data-testid="tab-packages">Пакеты</TabsTrigger>
        </TabsList>

        <div className="flex items-center gap-4">
          <Input
            placeholder="Поиск по ученику или типу оплаты..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="max-w-sm"
            data-testid="input-search-payments"
          />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]" data-testid="select-status-filter">
              <SelectValue placeholder="Статус" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все статусы</SelectItem>
              <SelectItem value="completed">Завершено</SelectItem>
              <SelectItem value="pending">В обработке</SelectItem>
              <SelectItem value="failed">Ошибка</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" data-testid="button-export" onClick={downloadExport}>
            Экспортировать
          </Button>
        </div>

        <TabsContent value="all" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Все платежи</CardTitle>
              <CardDescription>История всех транзакций</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={(paymentsQuery.data?.items as any) || []}
                columns={paymentColumns}
                onView={(item) => console.log("View payment", item)}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="subscriptions" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Оплата абонементов</CardTitle>
              <CardDescription>Платежи за абонементы</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable data={(paymentsQuery.data?.items as any) || []} columns={paymentColumns} onView={(item) => console.log("View payment", item)} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="classes" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Оплата занятий</CardTitle>
              <CardDescription>Разовые платежи за занятия</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable data={(paymentsQuery.data?.items as any) || []} columns={paymentColumns} onView={(item) => console.log("View payment", item)} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="packages" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Пакеты занятий</CardTitle>
              <CardDescription>Оплата пакетов занятий</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable data={(paymentsQuery.data?.items as any) || []} columns={paymentColumns} onView={(item) => console.log("View payment", item)} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
