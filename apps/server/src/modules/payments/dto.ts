import { z } from "zod";

export const paymentTypeEnum = z.enum(["subscription", "single", "package"]);
export type PaymentType = z.infer<typeof paymentTypeEnum>;

// UI may send "card"/"wallet" but for current implementation we treat them as SBP-online.
export const paymentMethodEnum = z.enum(["sbp", "card", "wallet", "cash"]);
export type PaymentMethod = z.infer<typeof paymentMethodEnum>;

export const createPaymentIntentDto = z.object({
  studentId: z.string().uuid().optional(),
  paymentType: paymentTypeEnum,
  method: paymentMethodEnum,
  amount: z.number().positive(),
  dueAt: z.string().datetime().optional(),
  description: z.string().max(255).optional(),
});

export type CreatePaymentIntentDto = z.infer<typeof createPaymentIntentDto>;

export const adminPaymentsQueryDto = z.object({
  tab: z.enum(["all", "subscriptions", "classes", "packages"]).optional(),
  status: z.enum(["all", "pending", "completed", "failed"]).optional(),
  q: z.string().max(200).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type AdminPaymentsQueryDto = z.infer<typeof adminPaymentsQueryDto>;

export const parentPaymentsOverviewQueryDto = z.object({
  studentId: z.string().uuid().optional(),
});
export type ParentPaymentsOverviewQueryDto = z.infer<typeof parentPaymentsOverviewQueryDto>;

export const sbpWebhookDto = z.object({
  providerId: z.string().min(1),
  status: z.enum(["pending", "completed", "failed"]),
  amount: z.number().positive().optional(),
  paidAt: z.string().datetime().optional(),
  raw: z.any().optional(),
});
export type SbpWebhookDto = z.infer<typeof sbpWebhookDto>;

// Dev helper: simulate bank callback without a real provider
export const devSimulatePaymentDto = z.object({
  paymentId: z.string().uuid(),
  status: z.enum(["pending", "completed", "failed"]),
});
export type DevSimulatePaymentDto = z.infer<typeof devSimulatePaymentDto>;


