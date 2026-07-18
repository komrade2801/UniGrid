import { randomUUID } from "node:crypto";

export type SbpCreateIntentArgs = {
  amountRub: number;
  description: string;
  transactionId: string;
  organizationId: string;
};

export type SbpCreateIntentResult = {
  provider: "sbp";
  providerId: string;
  payUrl: string;
  qrText: string;
  expiresAt: Date;
  providerData: Record<string, unknown>;
};

/**
 * Mock SBP provider.
 *
 * Real banks differ wildly (merchantId/accountId, signing, QR format, webhook auth).
 * This mock is intentionally simple: it returns a stable URL + "qrText" payload.
 */
export async function createSbpIntentMock(args: SbpCreateIntentArgs): Promise<SbpCreateIntentResult> {
  const providerId = `sbp_${randomUUID()}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  // In real SBP integrations, qrText could be an EMVCo payload; for UI we can encode URL.
  const payUrl = `https://sbp.example/pay?pid=${encodeURIComponent(providerId)}&tid=${encodeURIComponent(args.transactionId)}`;
  const qrText = payUrl;

  return {
    provider: "sbp",
    providerId,
    payUrl,
    qrText,
    expiresAt,
    providerData: {
      mock: true,
      organizationId: args.organizationId,
      transactionId: args.transactionId,
      description: args.description,
      amountRub: args.amountRub,
    },
  };
}







