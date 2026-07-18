import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { SalaryManagement } from "@/components/salary-management";
import { DollarSign, TrendingUp, TrendingDown, Wallet, Users, Target, Percent } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell } from "recharts";
import type { Activity } from "@shared/schema";

export default function OwnerFinances() {
  const [selectedGroup, setSelectedGroup] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("current");

  const { data: groups = [] } = useQuery<Activity[]>({
    queryKey: ["/api/activities"],
  });
  // TODO: remove mock data
  const stats = [
    { title: "Доход за месяц", value: "₽ 342,500", icon: DollarSign, trend: { value: "+8% за месяц", isPositive: true } },
    { title: "Расходы за месяц", value: "₽ 195,000", icon: TrendingDown, trend: { value: "+2% за месяц", isPositive: false } },
    { title: "Прибыль за месяц", value: "₽ 147,500", icon: TrendingUp, trend: { value: "+12% за месяц", isPositive: true } },
    { title: "Баланс", value: "₽ 450,000", icon: Wallet },
  ];

  const plReport = [
    { id: "1", category: "Доход от занятий", amount: "₽ 320,000", percentage: "93.4%", change: "+8%" },
    { id: "2", category: "Доход от абонементов", amount: "₽ 22,500", percentage: "6.6%", change: "+5%" },
    { id: "3", category: "Зарплата тренеров", amount: "₽ -120,000", percentage: "61.5%", change: "+3%" },
    { id: "4", category: "Аренда помещений", amount: "₽ -45,000", percentage: "23.1%", change: "0%" },
    { id: "5", category: "Коммунальные услуги", amount: "₽ -20,000", percentage: "10.3%", change: "+1%" },
    { id: "6", category: "Прочие расходы", amount: "₽ -10,000", percentage: "5.1%", change: "-2%" },
  ];

  const plColumns = [
    { key: "category", label: "Категория" },
    { key: "amount", label: "Сумма" },
    { key: "percentage", label: "% от общего" },
    {
      key: "change",
      label: "Изменение",
      render: (item: typeof plReport[0]) => {
        const isPositive = item.change.startsWith("+");
        return (
          <Badge variant={isPositive ? "default" : "secondary"}>
            {item.change}
          </Badge>
        );
      },
    },
  ];

  const transactions = [
    { id: "1", date: "14.10.2025", type: "Доход", description: "Оплата абонемента - Иван Иванов", amount: "₽ 5,000", status: "completed" },
    { id: "2", date: "14.10.2025", type: "Расход", description: "Зарплата - Анна Смирнова", amount: "₽ -40,000", status: "completed" },
    { id: "3", date: "13.10.2025", type: "Доход", description: "Оплата занятия - Мария Петрова", amount: "₽ 500", status: "completed" },
    { id: "4", date: "13.10.2025", type: "Расход", description: "Коммунальные платежи", amount: "₽ -5,000", status: "completed" },
    { id: "5", date: "12.10.2025", type: "Доход", description: "Оплата абонемента - Сергей Сидоров", amount: "₽ 5,000", status: "pending" },
  ];

  const transactionColumns = [
    { key: "date", label: "Дата" },
    {
      key: "type",
      label: "Тип",
      render: (item: typeof transactions[0]) => (
        <Badge variant={item.type === "Доход" ? "default" : "secondary"}>
          {item.type}
        </Badge>
      ),
    },
    { key: "description", label: "Описание" },
    { key: "amount", label: "Сумма" },
    {
      key: "status",
      label: "Статус",
      render: (item: typeof transactions[0]) => (
        <Badge variant={item.status === "completed" ? "default" : "secondary"}>
          {item.status === "completed" ? "Завершено" : "В обработке"}
        </Badge>
      ),
    },
  ];

  // TODO: remove mock data - динамика дохода
  const revenueData = [
    { month: "Июл", value: 290 },
    { month: "Авг", value: 310 },
    { month: "Сен", value: 317 },
    { month: "Окт", value: 342.5 },
  ];

  // TODO: remove mock data - динамика расходов
  const expensesData = [
    { month: "Июл", value: 175 },
    { month: "Авг", value: 185 },
    { month: "Сен", value: 191 },
    { month: "Окт", value: 195 },
  ];

  // TODO: remove mock data - динамика прибыли (может быть положительной или отрицательной)
  const profitData = [
    { month: "Июл", value: 115 },
    { month: "Авг", value: -25 },
    { month: "Сен", value: 126 },
    { month: "Окт", value: 147.5 },
  ];

  // TODO: remove mock data - динамика баланса
  const balanceData = [
    { month: "Июл", value: 320 },
    { month: "Авг", value: 390 },
    { month: "Сен", value: 415 },
    { month: "Окт", value: 450 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Финансовая отчётность</h1>
          <p className="text-muted-foreground">P&L отчёт и история движения средств</p>
        </div>
        <Select defaultValue="october">
          <SelectTrigger className="w-[180px]" data-testid="select-period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="october">Октябрь 2025</SelectItem>
            <SelectItem value="september">Сентябрь 2025</SelectItem>
            <SelectItem value="august">Август 2025</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card data-testid="card-stat-доход-за-месяц">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <h3 className="text-sm font-medium text-muted-foreground">Доход за месяц</h3>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-stat-value-доход-за-месяц">
              ₽ 342,500
            </div>
            <p className="text-xs text-chart-2">+8% за месяц</p>
            <div className="h-[60px] mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueData}>
                  <Bar 
                    dataKey="value" 
                    fill="hsl(var(--chart-2))" 
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card data-testid="card-stat-расходы-за-месяц">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <h3 className="text-sm font-medium text-muted-foreground">Расходы за месяц</h3>
            <TrendingDown className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-stat-value-расходы-за-месяц">
              ₽ 195,000
            </div>
            <p className="text-xs text-destructive">+2% за месяц</p>
            <div className="h-[60px] mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={expensesData}>
                  <Bar 
                    dataKey="value" 
                    fill="hsl(var(--destructive))" 
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card data-testid="card-stat-прибыль-за-месяц">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <h3 className="text-sm font-medium text-muted-foreground">Прибыль за месяц</h3>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-stat-value-прибыль-за-месяц">
              ₽ 147,500
            </div>
            <p className="text-xs text-chart-2">+12% за месяц</p>
            <div className="h-[60px] mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={profitData}>
                  <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                    {profitData.map((entry, index) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={entry.value >= 0 ? "hsl(var(--chart-2))" : "hsl(var(--destructive))"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card data-testid="card-stat-баланс">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <h3 className="text-sm font-medium text-muted-foreground">Баланс</h3>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-stat-value-баланс">
              ₽ 450,000
            </div>
            <p className="text-xs text-muted-foreground">Текущий баланс</p>
            <div className="h-[60px] mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={balanceData}>
                  <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                    {balanceData.map((entry, index) => {
                      const prevValue = index > 0 ? balanceData[index - 1].value : entry.value;
                      const isIncrease = entry.value >= prevValue;
                      return (
                        <Cell 
                          key={`cell-${index}`} 
                          fill={isIncrease ? "hsl(var(--chart-2))" : "hsl(var(--destructive))"}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ключевые метрики</CardTitle>
          <CardDescription>Показатели эффективности бизнеса</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="h-4 w-4" />
                <span>LTV (Lifetime Value)</span>
              </div>
              <div className="text-3xl font-bold" data-testid="text-metric-ltv">₽ 45,000</div>
              <p className="text-xs text-muted-foreground">
                Средний доход с клиента за всё время
              </p>
              <div className="flex items-center gap-1 text-xs text-chart-2">
                <TrendingUp className="h-3 w-3" />
                <span>+15% к прошлому периоду</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Target className="h-4 w-4" />
                <span>CAC (Customer Acquisition Cost)</span>
              </div>
              <div className="text-3xl font-bold" data-testid="text-metric-cac">₽ 3,500</div>
              <p className="text-xs text-muted-foreground">
                Стоимость привлечения одного клиента
              </p>
              <div className="flex items-center gap-1 text-xs text-chart-2">
                <TrendingDown className="h-3 w-3" />
                <span>-8% к прошлому периоду</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <DollarSign className="h-4 w-4" />
                <span>ARPU (Average Revenue Per User)</span>
              </div>
              <div className="text-3xl font-bold" data-testid="text-metric-arpu">₽ 5,200</div>
              <p className="text-xs text-muted-foreground">
                Средний доход на одного пользователя в месяц
              </p>
              <div className="flex items-center gap-1 text-xs text-chart-2">
                <TrendingUp className="h-3 w-3" />
                <span>+6% к прошлому периоду</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Percent className="h-4 w-4" />
                  <span>LTV/CAC Ratio</span>
                </div>
                <div className="text-3xl font-bold" data-testid="text-metric-ltv-cac">12.9x</div>
                <p className="text-xs text-muted-foreground">
                  Соотношение LTV к CAC (оптимально: &gt; 3x)
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="h-4 w-4" />
                  <span>Churn Rate</span>
                </div>
                <div className="text-3xl font-bold" data-testid="text-metric-churn">4.2%</div>
                <p className="text-xs text-muted-foreground">
                  Показатель оттока клиентов в месяц
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="pl">
        <TabsList>
          <TabsTrigger value="pl" data-testid="tab-pl">P&L отчёт</TabsTrigger>
          <TabsTrigger value="transactions" data-testid="tab-transactions">История движения средств</TabsTrigger>
          <TabsTrigger value="salary" data-testid="tab-salary">Зарплата</TabsTrigger>
        </TabsList>

        <TabsContent value="pl" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Отчёт о прибылях и убытках</CardTitle>
              <CardDescription>Детальная разбивка доходов и расходов</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable data={plReport} columns={plColumns} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="transactions" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>История движения средств</CardTitle>
              <CardDescription>Все транзакции за выбранный период</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4 mb-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="filter-group">Фильтр по группе</Label>
                    <Select value={selectedGroup} onValueChange={setSelectedGroup}>
                      <SelectTrigger id="filter-group" data-testid="select-filter-group">
                        <SelectValue placeholder="Выберите группу" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Все группы</SelectItem>
                        {groups.map((group) => (
                          <SelectItem key={group.id} value={group.id}>
                            {group.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="filter-month">Фильтр по месяцу</Label>
                    <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                      <SelectTrigger id="filter-month" data-testid="select-filter-month">
                        <SelectValue placeholder="Выберите месяц" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="current">Текущий месяц</SelectItem>
                        <SelectItem value="last">Прошлый месяц</SelectItem>
                        <SelectItem value="october">Октябрь 2025</SelectItem>
                        <SelectItem value="september">Сентябрь 2025</SelectItem>
                        <SelectItem value="august">Август 2025</SelectItem>
                        <SelectItem value="july">Июль 2025</SelectItem>
                        <SelectItem value="all">Все время</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {(selectedGroup !== "all" || selectedMonth !== "current") && (
                  <div className="text-sm text-muted-foreground">
                    Фильтры активны: 
                    {selectedGroup !== "all" && ` Группа: ${groups.find(g => g.id === selectedGroup)?.title || "выбрана"}`}
                    {selectedMonth !== "current" && ` | Период: ${selectedMonth === "all" ? "Все время" : selectedMonth === "last" ? "Прошлый месяц" : selectedMonth}`}
                  </div>
                )}
              </div>
              <DataTable
                data={transactions}
                columns={transactionColumns}
                onView={(item) => console.log("View transaction", item)}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="salary" className="mt-6">
          <SalaryManagement />
        </TabsContent>
      </Tabs>
    </div>
  );
}
