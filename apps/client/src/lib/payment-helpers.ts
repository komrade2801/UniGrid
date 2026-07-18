import type { Payment, StudentSubscription } from "@shared/schema";

/**
 * Интерфейс для месячного платежа (обратная совместимость с MonthlyPayment)
 */
export interface MonthlyPaymentData {
  id: string;
  studentName: string;
  groupId: string;
  month: number;
  year: number;
  amount: number;
  status: "paid" | "unpaid" | "overdue" | "partial";
  paidAmount?: number;
  paidDate?: string;
  notes?: string;
}

/**
 * Получить месячные платежи для группы
 * Агрегирует данные из payments и student_subscriptions
 * 
 * @param groupId - ID группы
 * @param month - месяц (1-12)
 * @param year - год
 * @param payments - массив всех платежей
 * @param subscriptions - массив всех абонементов
 * @param students - массив студентов (для получения имен)
 */
export function getMonthlyPayments(
  groupId: string,
  month: number,
  year: number,
  payments: Payment[] = [],
  subscriptions: StudentSubscription[] = [],
  students: Array<{ id: string; name?: string }> = []
): MonthlyPaymentData[] {
  // Фильтруем платежи за указанный месяц/год
  const monthPayments = payments.filter(payment => {
    if (!payment.createdAt) return false;
    const paymentDate = new Date(payment.createdAt);
    return (
      paymentDate.getMonth() + 1 === month &&
      paymentDate.getFullYear() === year &&
      payment.direction === "income" &&
      payment.category === "subscription_sale"
    );
  });

  // Группируем по студентам
  const paymentsByStudent = new Map<string, MonthlyPaymentData>();

  for (const payment of monthPayments) {
    // Находим абонемент, связанный с платежом
    const subscription = subscriptions.find(sub => sub.id === payment.subscriptionId);
    if (!subscription) continue;

    const studentId = subscription.studentId;
    const student = students.find(s => s.id === studentId);
    const studentName = student?.name || studentId;

    const existing = paymentsByStudent.get(studentId);
    if (existing) {
      // Агрегируем суммы
      existing.amount += Number(payment.amountFinal || payment.amountBase || 0);
      if (payment.status === "confirmed") {
        existing.paidAmount = (existing.paidAmount || 0) + Number(payment.amountFinal || payment.amountBase || 0);
        if (!existing.paidDate) {
          existing.paidDate = payment.createdAt ? new Date(payment.createdAt).toISOString().split('T')[0] : undefined;
        }
      }
      // Обновляем статус
      if (payment.status === "confirmed" && existing.status === "unpaid") {
        existing.status = existing.paidAmount && existing.paidAmount < existing.amount ? "partial" : "paid";
      }
    } else {
      const amount = Number(payment.amountFinal || payment.amountBase || 0);
      const isPaid = payment.status === "confirmed";
      
      paymentsByStudent.set(studentId, {
        id: payment.id,
        studentName,
        groupId,
        month,
        year,
        amount,
        status: isPaid ? "paid" : "unpaid",
        paidAmount: isPaid ? amount : 0,
        paidDate: isPaid && payment.createdAt ? new Date(payment.createdAt).toISOString().split('T')[0] : undefined,
        notes: payment.calculationDetails?.notes,
      });
    }
  }

  // Также проверяем абонементы без платежей (неоплаченные)
  for (const subscription of subscriptions) {
    // Проверяем, относится ли абонемент к этой группе (через accessRules)
    const isForThisGroup = 
      subscription.accessRules?.allowedGroupIds?.includes(groupId) ||
      subscription.accessRules?.allowedTags?.some(tag => {
        // Нужно будет проверять теги группы
        return true; // Упрощенная проверка
      });

    if (!isForThisGroup) continue;

    const studentId = subscription.studentId;
    if (paymentsByStudent.has(studentId)) continue; // Уже есть платеж

    const student = students.find(s => s.id === studentId);
    const studentName = student?.name || studentId;

    // Проверяем период абонемента
    if (subscription.startDate && subscription.endDate) {
      const startDate = new Date(subscription.startDate);
      const endDate = new Date(subscription.endDate);
      const targetDate = new Date(year, month - 1, 1);

      if (targetDate >= startDate && targetDate <= endDate) {
        // Абонемент активен в этом месяце, но нет платежа
        paymentsByStudent.set(studentId, {
          id: subscription.id,
          studentName,
          groupId,
          month,
          year,
          amount: 0, // Нужно будет получать из настроек группы
          status: "unpaid",
        });
      }
    }
  }

  return Array.from(paymentsByStudent.values());
}

/**
 * Получить все месячные платежи для группы за год
 */
export function getYearlyMonthlyPayments(
  groupId: string,
  year: number,
  payments: Payment[] = [],
  subscriptions: StudentSubscription[] = [],
  students: Array<{ id: string; name?: string }> = []
): MonthlyPaymentData[] {
  const result: MonthlyPaymentData[] = [];
  
  for (let month = 1; month <= 12; month++) {
    const monthPayments = getMonthlyPayments(
      groupId,
      month,
      year,
      payments,
      subscriptions,
      students
    );
    result.push(...monthPayments);
  }

  return result;
}

/**
 * Получить статистику платежей за месяц
 */
export function getMonthlyPaymentStats(
  groupId: string,
  month: number,
  year: number,
  payments: Payment[] = [],
  subscriptions: StudentSubscription[] = [],
  students: Array<{ id: string; name?: string }> = []
): {
  total: number;
  paid: number;
  unpaid: number;
  partial: number;
  count: number;
} {
  const monthlyPayments = getMonthlyPayments(
    groupId,
    month,
    year,
    payments,
    subscriptions,
    students
  );

  let total = 0;
  let paid = 0;
  let unpaid = 0;
  let partial = 0;

  for (const payment of monthlyPayments) {
    total += payment.amount;
    if (payment.status === "paid") {
      paid += payment.amount;
    } else if (payment.status === "unpaid") {
      unpaid += payment.amount;
    } else if (payment.status === "partial") {
      partial += payment.amount;
    }
  }

  return {
    total,
    paid,
    unpaid,
    partial,
    count: monthlyPayments.length,
  };
}

