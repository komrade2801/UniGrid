import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import {
  organizations,
  organizationMembers,
  payments,
  transactions,
  userRelationships,
  users,
} from "@shared/schema";
import { and, desc, eq, gte, inArray, lt, sql, sum, count, or } from "drizzle-orm";
import { getMemberWithPermissions } from "../../lib/access-control.js";
import type {
  AdminPaymentsQueryDto,
  CreatePaymentIntentDto,
  ParentPaymentsOverviewQueryDto,
  PaymentMethod,
  PaymentType,
  SbpWebhookDto,
} from "./dto.js";
import { adminPaymentsQueryDto, parentPaymentsOverviewQueryDto, sbpWebhookDto } from "./dto.js";
import type { DevSimulatePaymentDto } from "./dto.js";
import { createSbpIntentMock } from "./providers/sbp-mock.js";
import { createNotificationsQueue } from "../../lib/queues.js";
import { env } from "../../lib/env.js";

const db = getDb();

function mapPaymentTypeToCategory(t: PaymentType) {
  if (t === "subscription") return "subscription_sale" as const;
  if (t === "single") return "single_visit_sale" as const;
  return "package_sale" as const;
}

function normalizeMethod(m: PaymentMethod) {
  if (m === "cash") return "cash" as const;
  return "sbp" as const; // card/wallet/sbp => SBP for now
}

async function assertCanPayForStudent(args: {
  organizationId: string;
  requesterUserId: string;
  studentMemberId: string;
}) {
  const [row] = await db
    .select({
      memberId: organizationMembers.id,
      studentUserId: organizationMembers.userId,
    })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.id, args.studentMemberId), eq(organizationMembers.organizationId, args.organizationId)))
    .limit(1);

  if (!row) return { ok: false as const, reason: "student_not_found" as const };

  if (row.studentUserId === args.requesterUserId) {
    return { ok: true as const, studentUserId: row.studentUserId };
  }

  const [rel] = await db
    .select()
    .from(userRelationships)
    .where(and(eq(userRelationships.parentId, args.requesterUserId), eq(userRelationships.childId, row.studentUserId)))
    .limit(1);

  if (!rel) return { ok: false as const, reason: "not_related" as const };
  return { ok: true as const, studentUserId: row.studentUserId };
}

export async function createPaymentIntentHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const userId = c.get("userId");
    if (!memberId || !organizationId || !userId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.finances?.createPayments) {
      return c.json({ error: "Нет прав на создание платежей" }, 403);
    }

    const body = c.req.valid("json") as CreatePaymentIntentDto;
    const method = normalizeMethod(body.method);
    const category = mapPaymentTypeToCategory(body.paymentType);
    const amountStr = Number(body.amount).toFixed(2);
    const now = new Date();

    const studentId = body.studentId ?? null;
    if (studentId) {
      const allowed = await assertCanPayForStudent({
        organizationId,
        requesterUserId: userId,
        studentMemberId: studentId,
      });
      if (!allowed.ok) {
        return c.json({ error: "Нельзя оплатить за выбранного ученика" }, 403);
      }
    }

    const result = await db.transaction(async (tx) => {
      const [t] = await tx
        .insert(transactions)
        .values({
          organizationId,
          amount: amountStr,
          method,
          provider: method === "sbp" ? "sbp" : null,
          status: "pending",
          processedAt: now,
          updatedAt: now,
        })
        .returning();

      if (!t) throw new Error("failed_to_create_transaction");

      let sbp: null | { payUrl: string; qrText: string; expiresAt: string } = null;

      if (method === "sbp") {
        // In future: choose provider based on organization.settings.integrations.sbp.bank
        const [org] = await tx
          .select({ settings: organizations.settings })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
          .limit(1);

        const description =
          body.description ||
          (category === "subscription_sale"
            ? "Оплата абонемента"
            : category === "single_visit_sale"
              ? "Оплата занятия"
              : "Оплата пакета занятий");

        const intent = await createSbpIntentMock({
          amountRub: Number(body.amount),
          description,
          transactionId: t.id,
          organizationId,
        });

        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const _unusedOrgSettings = org?.settings; // keep for future real provider selection

        const [updated] = await tx
          .update(transactions)
          .set({
            provider: intent.provider,
            providerId: intent.providerId,
            payUrl: intent.payUrl,
            qrText: intent.qrText,
            providerData: intent.providerData,
            expiresAt: intent.expiresAt,
            updatedAt: now,
          })
          .where(eq(transactions.id, t.id))
          .returning();

        if (!updated) throw new Error("failed_to_update_transaction_with_provider");

        sbp = {
          payUrl: updated.payUrl!,
          qrText: updated.qrText!,
          expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : intent.expiresAt.toISOString(),
        };
      }

      const [p] = await tx
        .insert(payments)
        .values({
          organizationId,
          direction: "income",
          category,
          userPayerId: userId,
          studentId,
          amountBase: amountStr,
          amountAdjustment: "0",
          amountFinal: amountStr,
          calculationDetails: {
            description: body.description,
            paymentType: body.paymentType,
            requestedMethod: body.method,
          },
          transactionId: t.id,
          status: "pending",
          dueAt: body.dueAt ? new Date(body.dueAt) : null,
          updatedAt: now,
          createdAt: now,
        })
        .returning();

      if (!p) throw new Error("failed_to_create_payment");

      return { payment: p, sbp };
    });

    return c.json(
      {
        paymentId: result.payment.id,
        status: result.payment.status,
        amount: result.payment.amountFinal,
        sbp: result.sbp,
      },
      200
    );
  } catch (error) {
    console.error("[Payments] createPaymentIntentHandler error:", error);
    return c.json({ error: "Не удалось создать платёж" }, 500);
  }
}

export async function getParentPaymentsOverviewHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const userId = c.get("userId");
    if (!memberId || !organizationId || !userId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.finances?.viewPayments) {
      return c.json({ error: "Нет прав на просмотр платежей" }, 403);
    }

    const query = parentPaymentsOverviewQueryDto.parse({
      studentId: c.req.query("studentId") || undefined,
    }) as ParentPaymentsOverviewQueryDto;

    // Resolve accessible studentMemberIds for parent/student
    const childUserIds = await db
      .select({ childId: userRelationships.childId })
      .from(userRelationships)
      .where(eq(userRelationships.parentId, userId));

    const possibleUserIds = [userId, ...childUserIds.map((r) => r.childId)];
    const memberships = await db
      .select({ id: organizationMembers.id, userId: organizationMembers.userId })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.organizationId, organizationId), inArray(organizationMembers.userId, possibleUserIds)));

    const accessibleStudentMemberIds = memberships.map((m) => m.id);
    const targetStudentIds = query.studentId ? [query.studentId] : accessibleStudentMemberIds;

    if (query.studentId) {
      const allowed = await assertCanPayForStudent({
        organizationId,
        requesterUserId: userId,
        studentMemberId: query.studentId,
      });
      if (!allowed.ok) return c.json({ error: "Нет доступа к ученику" }, 403);
    }

    const now = new Date();
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const baseWhere = and(
      eq(payments.organizationId, organizationId),
      eq(payments.direction, "income"),
      targetStudentIds.length ? inArray(payments.studentId, targetStudentIds) : sql`true`
    );

    const history = await db
      .select({
        id: payments.id,
        createdAt: payments.createdAt,
        category: payments.category,
        amount: payments.amountFinal,
        status: payments.status,
        method: transactions.method,
        dueAt: payments.dueAt,
        studentName: users.fullName,
      })
      .from(payments)
      .leftJoin(transactions, eq(payments.transactionId, transactions.id))
      .leftJoin(organizationMembers, eq(payments.studentId, organizationMembers.id))
      .leftJoin(users, eq(organizationMembers.userId, users.id))
      .where(baseWhere)
      .orderBy(desc(payments.createdAt))
      .limit(50);

    const upcoming = await db
      .select({
        id: payments.id,
        dueAt: payments.dueAt,
        category: payments.category,
        amount: payments.amountFinal,
        status: payments.status,
      })
      .from(payments)
      .where(and(baseWhere, eq(payments.status, "pending"), sql`${payments.dueAt} is not null`, gte(payments.dueAt, now)))
      .orderBy(payments.dueAt);

    const [spentRow] = await db
      .select({ spent: sum(payments.amountFinal) })
      .from(payments)
      .where(and(baseWhere, eq(payments.status, "completed"), gte(payments.createdAt, threeMonthsAgo)));

    const [upcomingRow] = await db
      .select({ upcoming: sum(payments.amountFinal) })
      .from(payments)
      .where(and(baseWhere, eq(payments.status, "pending"), sql`${payments.dueAt} is not null`, gte(payments.dueAt, now)));

    const [paidUntilRow] = await db
      .select({ paidUntil: sql<Date | null>`max(${payments.dueAt})` })
      .from(payments)
      .where(and(baseWhere, eq(payments.status, "completed"), sql`${payments.dueAt} is not null`));

    const [balanceRow] = await db
      .select({ balance: sum(payments.amountFinal) })
      .from(payments)
      .where(and(baseWhere, eq(payments.status, "completed")));

    return c.json(
      {
        stats: {
          balance: balanceRow?.balance ?? "0",
          paidUntil: paidUntilRow?.paidUntil ? (paidUntilRow.paidUntil as any).toISOString() : null,
          spent: spentRow?.spent ?? "0",
          upcoming: upcomingRow?.upcoming ?? "0",
        },
        upcoming,
        history,
      },
      200
    );
  } catch (error) {
    console.error("[Payments] getParentPaymentsOverviewHandler error:", error);
    return c.json({ error: "Не удалось получить платежи" }, 500);
  }
}

export async function getParentStudentsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    const userId = c.get("userId");
    if (!memberId || !organizationId || !userId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.finances?.viewPayments) {
      return c.json({ error: "Нет прав" }, 403);
    }

    const childUserIds = await db
      .select({ childId: userRelationships.childId })
      .from(userRelationships)
      .where(eq(userRelationships.parentId, userId));

    const possibleUserIds = [userId, ...childUserIds.map((r) => r.childId)];

    const rows = await db
      .select({
        memberId: organizationMembers.id,
        userId: organizationMembers.userId,
        fullName: users.fullName,
        roleId: organizationMembers.roleId,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(eq(organizationMembers.organizationId, organizationId), inArray(organizationMembers.userId, possibleUserIds)))
      .limit(50);

    return c.json(
      {
        students: rows.map((r) => ({
          id: r.memberId,
          userId: r.userId,
          name: r.fullName,
        })),
      },
      200
    );
  } catch (error) {
    console.error("[Payments] getParentStudentsHandler error:", error);
    return c.json({ error: "Не удалось получить список учеников" }, 500);
  }
}

function getMonthRange(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  return { start, end };
}

export async function getAdminPaymentsHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.finances?.viewPayments) {
      return c.json({ error: "Нет прав на просмотр платежей" }, 403);
    }

    const query = (adminPaymentsQueryDto.parse({
      tab: c.req.query("tab") || undefined,
      status: c.req.query("status") || undefined,
      q: c.req.query("q") || undefined,
      month: c.req.query("month") || undefined,
      year: c.req.query("year") || undefined,
    }) as AdminPaymentsQueryDto) ?? {};

    const now = new Date();
    const year = query.year ?? now.getUTCFullYear();
    const month = query.month ?? now.getUTCMonth() + 1;
    const { start, end } = getMonthRange(year, month);

    const tab = query.tab ?? "all";
    const status = query.status ?? "all";
    const q = query.q?.trim();

    const categoryFilter =
      tab === "subscriptions"
        ? ["subscription_sale"]
        : tab === "classes"
          ? ["single_visit_sale"]
          : tab === "packages"
            ? ["package_sale"]
            : null;

    const whereParts: any[] = [
      eq(payments.organizationId, organizationId),
      eq(payments.direction, "income"),
      gte(payments.createdAt, start),
      lt(payments.createdAt, end),
    ];
    if (categoryFilter) whereParts.push(inArray(payments.category, categoryFilter as any));
    if (status !== "all") whereParts.push(eq(payments.status, status));

    if (q) {
      const like = `%${q.toLowerCase()}%`;
      whereParts.push(
        or(
          sql`lower(${users.fullName}) like ${like}`,
          sql`lower(${payments.category}) like ${like}`
        )
      );
    }

    const items = await db
      .select({
        id: payments.id,
        createdAt: payments.createdAt,
        studentName: users.fullName,
        studentId: payments.studentId,
        category: payments.category,
        amount: payments.amountFinal,
        method: transactions.method,
        status: payments.status,
      })
      .from(payments)
      .leftJoin(transactions, eq(payments.transactionId, transactions.id))
      .leftJoin(organizationMembers, eq(payments.studentId, organizationMembers.id))
      .leftJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(...whereParts))
      .orderBy(desc(payments.createdAt))
      .limit(500);

    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    const startTomorrow = new Date(startToday.getTime() + 24 * 60 * 60 * 1000);

    const baseMonthWhere = and(eq(payments.organizationId, organizationId), eq(payments.direction, "income"), gte(payments.createdAt, start), lt(payments.createdAt, end));

    const [revDay] = await db
      .select({ amount: sum(payments.amountFinal) })
      .from(payments)
      .where(and(eq(payments.status, "completed"), eq(payments.organizationId, organizationId), eq(payments.direction, "income"), gte(payments.createdAt, startToday), lt(payments.createdAt, startTomorrow)));

    const [revMonth] = await db
      .select({ amount: sum(payments.amountFinal) })
      .from(payments)
      .where(and(baseMonthWhere, eq(payments.status, "completed")));

    const [successCount] = await db
      .select({ c: count() })
      .from(payments)
      .where(and(baseMonthWhere, eq(payments.status, "completed")));

    const [failedCount] = await db
      .select({ c: count() })
      .from(payments)
      .where(and(baseMonthWhere, eq(payments.status, "failed")));

    const [pendingCount] = await db
      .select({ c: count() })
      .from(payments)
      .where(and(baseMonthWhere, eq(payments.status, "pending")));

    return c.json(
      {
        period: { month, year },
        stats: {
          revenueDay: revDay?.amount ?? "0",
          revenueMonth: revMonth?.amount ?? "0",
          successful: successCount?.c ?? 0,
          overdue: failedCount?.c ?? 0,
          pending: pendingCount?.c ?? 0,
        },
        items,
      },
      200
    );
  } catch (error) {
    console.error("[Payments] getAdminPaymentsHandler error:", error);
    return c.json({ error: "Не удалось получить платежи" }, 500);
  }
}

export async function exportAdminPaymentsCsvHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.finances?.exportFinancialData) {
      return c.json({ error: "Нет прав на экспорт" }, 403);
    }

    // Reuse the same query validation
    const query = (adminPaymentsQueryDto.parse({
      tab: c.req.query("tab") || undefined,
      status: c.req.query("status") || undefined,
      q: c.req.query("q") || undefined,
      month: c.req.query("month") || undefined,
      year: c.req.query("year") || undefined,
    }) as AdminPaymentsQueryDto) ?? {};

    const now = new Date();
    const year = query.year ?? now.getUTCFullYear();
    const month = query.month ?? now.getUTCMonth() + 1;
    const { start, end } = getMonthRange(year, month);

    const tab = query.tab ?? "all";
    const status = query.status ?? "all";
    const q = query.q?.trim();

    const categoryFilter =
      tab === "subscriptions"
        ? ["subscription_sale"]
        : tab === "classes"
          ? ["single_visit_sale"]
          : tab === "packages"
            ? ["package_sale"]
            : null;

    const whereParts: any[] = [
      eq(payments.organizationId, organizationId),
      eq(payments.direction, "income"),
      gte(payments.createdAt, start),
      lt(payments.createdAt, end),
    ];
    if (categoryFilter) whereParts.push(inArray(payments.category, categoryFilter as any));
    if (status !== "all") whereParts.push(eq(payments.status, status));
    if (q) {
      const like = `%${q.toLowerCase()}%`;
      whereParts.push(
        or(
          sql`lower(${users.fullName}) like ${like}`,
          sql`lower(${payments.category}) like ${like}`
        )
      );
    }

    const rows = await db
      .select({
        createdAt: payments.createdAt,
        studentName: users.fullName,
        category: payments.category,
        amount: payments.amountFinal,
        method: transactions.method,
        status: payments.status,
      })
      .from(payments)
      .leftJoin(transactions, eq(payments.transactionId, transactions.id))
      .leftJoin(organizationMembers, eq(payments.studentId, organizationMembers.id))
      .leftJoin(users, eq(organizationMembers.userId, users.id))
      .where(and(...whereParts))
      .orderBy(desc(payments.createdAt))
      .limit(5000);

    const header = ["Дата", "Ученик", "Тип оплаты", "Сумма", "Метод оплаты", "Статус"];
    const csvLines = [header.join(";")];
    for (const r of rows) {
      const line = [
        r.createdAt ? new Date(r.createdAt).toISOString() : "",
        (r.studentName || "").replaceAll(";", ","),
        r.category,
        String(r.amount ?? ""),
        String(r.method ?? ""),
        String(r.status ?? ""),
      ];
      csvLines.push(line.join(";"));
    }
    const csv = "\uFEFF" + csvLines.join("\n"); // BOM for Excel

    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="payments_${year}-${String(month).padStart(2, "0")}.csv"`);
    return c.body(csv, 200);
  } catch (error) {
    console.error("[Payments] exportAdminPaymentsCsvHandler error:", error);
    return c.json({ error: "Не удалось экспортировать" }, 500);
  }
}

export async function sbpWebhookHandler(c: Context) {
  try {
    const secret = env.SBP_WEBHOOK_SECRET;
    if (secret) {
      const got = c.req.header("x-unigrid-secret");
      if (!got || got !== secret) return c.json({ error: "Invalid signature" }, 401);
    }

    const body = (await c.req.json().catch(() => null)) as unknown;
    const payload = (sbpWebhookDto.parse(body) as SbpWebhookDto) ?? null;
    if (!payload) return c.json({ error: "Bad payload" }, 400);

    const now = new Date();
    const paidAt = payload.paidAt ? new Date(payload.paidAt) : now;

    // Find transaction by providerId
    const [txRow] = await db
      .select({ id: transactions.id, organizationId: transactions.organizationId, status: transactions.status })
      .from(transactions)
      .where(eq(transactions.providerId, payload.providerId))
      .limit(1);

    if (!txRow) return c.json({ ok: true, skipped: "transaction_not_found" }, 200);

    await db
      .update(transactions)
      .set({
        status: payload.status,
        providerData: payload.raw ?? {},
        updatedAt: now,
      })
      .where(eq(transactions.id, txRow.id));

    const [paymentRow] = await db
      .select({ id: payments.id, status: payments.status })
      .from(payments)
      .where(eq(payments.transactionId, txRow.id))
      .limit(1);

    if (!paymentRow) return c.json({ ok: true, skipped: "payment_not_found" }, 200);

    await db
      .update(payments)
      .set({
        status: payload.status,
        paidAt: payload.status === "completed" ? paidAt : null,
        updatedAt: now,
      })
      .where(eq(payments.id, paymentRow.id));

    // Notify on transition to completed
    if (payload.status === "completed" && paymentRow.status !== "completed") {
      try {
        const q = createNotificationsQueue();
        await q.add(
          "payment_received",
          { type: "payment_received", organizationId: txRow.organizationId, paymentId: paymentRow.id },
          { removeOnComplete: 1000, removeOnFail: 5000 }
        );
      } catch (e) {
        // No Redis configured / queue down - don't fail webhook
        console.warn("[Payments] webhook: cannot enqueue notification:", e);
      }
    }

    return c.json({ ok: true }, 200);
  } catch (error) {
    console.error("[Payments] sbpWebhookHandler error:", error);
    return c.json({ error: "Webhook processing failed" }, 500);
  }
}

export async function devSimulatePaymentHandler(c: Context) {
  try {
    // Never allow in production
    if (env.NODE_ENV === "production") return c.json({ error: "Not available" }, 404);

    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");
    if (!memberId || !organizationId) return c.json({ error: "Не авторизован" }, 401);

    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions?.finances?.processPayments) {
      return c.json({ error: "Нет прав" }, 403);
    }

    const body = (c.req.valid("json") as DevSimulatePaymentDto) ?? null;
    if (!body) return c.json({ error: "Bad payload" }, 400);

    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [p] = await tx
        .select({
          id: payments.id,
          organizationId: payments.organizationId,
          transactionId: payments.transactionId,
          status: payments.status,
        })
        .from(payments)
        .where(and(eq(payments.id, body.paymentId), eq(payments.organizationId, organizationId)))
        .limit(1);

      if (!p) return null;

      if (p.transactionId) {
        await tx
          .update(transactions)
          .set({ status: body.status, updatedAt: now })
          .where(eq(transactions.id, p.transactionId));
      }

      await tx
        .update(payments)
        .set({
          status: body.status,
          paidAt: body.status === "completed" ? now : null,
          updatedAt: now,
        })
        .where(eq(payments.id, p.id));

      return p;
    });

    if (!updated) return c.json({ error: "Платёж не найден" }, 404);

    if (body.status === "completed" && updated.status !== "completed") {
      try {
        const q = createNotificationsQueue();
        await q.add(
          "payment_received",
          { type: "payment_received", organizationId, paymentId: updated.id },
          { removeOnComplete: 1000, removeOnFail: 5000 }
        );
      } catch (e) {
        console.warn("[Payments] dev simulate: cannot enqueue notification:", e);
      }
    }

    return c.json({ ok: true }, 200);
  } catch (error) {
    console.error("[Payments] devSimulatePaymentHandler error:", error);
    return c.json({ error: "Не удалось симулировать оплату" }, 500);
  }
}


