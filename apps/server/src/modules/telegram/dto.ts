import { z } from "zod";

export const telegramWebhookUpdateDto = z.any();

export type TelegramWebhookUpdateDto = z.infer<typeof telegramWebhookUpdateDto>;


