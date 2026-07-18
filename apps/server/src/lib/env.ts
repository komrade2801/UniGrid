import { z } from "zod";

/**
 * Схема валидации переменных окружения
 */
const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL обязателен"),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET должен быть минимум 32 символа"),
  CORS_ORIGIN: z.string().min(1).optional(), // Обязателен в production (см. refine ниже)
  // Timezone (used for human-readable date/time formatting)
  APP_TIMEZONE: z.string().optional(),
  // Scheduler timezone (cron trigger timezone)
  SCHEDULER_TIMEZONE: z.string().optional(),
  // Integrations / async jobs
  REDIS_URL: z.string().url().optional(),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  TELEGRAM_BOT_USERNAME: z.string().min(1).optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1).optional(),
  TELEGRAM_BOT_API_SECRET: z.string().min(1).optional(),
  // MAX Bot (опционально)
  MAX_BOT_TOKEN: z.string().min(1).optional(),
  MAX_BOT_API_SECRET: z.string().min(1).optional(),
  // Шаблон ссылки привязки (если известен/настроен в окружении), например:
  // "https://max.ru/@YourBot?start={token}"
  MAX_BOT_LINK_TEMPLATE: z.string().min(1).optional(),
  // Payments / SBP webhook (optional; if set, `/api/payments/sbp/webhook` validates header `x-unigrid-secret`)
  SBP_WEBHOOK_SECRET: z.string().min(1).optional(),
}).superRefine((data, ctx) => {
  if (data.NODE_ENV === "production" && !data.CORS_ORIGIN) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "CORS_ORIGIN обязателен в production",
      path: ["CORS_ORIGIN"],
    });
  }
});

/**
 * Валидированные переменные окружения
 * Выбрасывает ошибку при отсутствии обязательных переменных
 */
export const env = envSchema.parse({
  DATABASE_URL: process.env.DATABASE_URL,
  PORT: process.env.PORT,
  NODE_ENV: process.env.NODE_ENV,
  JWT_SECRET: process.env.JWT_SECRET,
  CORS_ORIGIN: process.env.CORS_ORIGIN,
  APP_TIMEZONE: process.env.APP_TIMEZONE,
  SCHEDULER_TIMEZONE: process.env.SCHEDULER_TIMEZONE,
  REDIS_URL: process.env.REDIS_URL,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME,
  TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  TELEGRAM_BOT_API_SECRET: process.env.TELEGRAM_BOT_API_SECRET,
  MAX_BOT_TOKEN: process.env.MAX_BOT_TOKEN,
  MAX_BOT_API_SECRET: process.env.MAX_BOT_API_SECRET,
  MAX_BOT_LINK_TEMPLATE: process.env.MAX_BOT_LINK_TEMPLATE,
  SBP_WEBHOOK_SECRET: process.env.SBP_WEBHOOK_SECRET,
});

export type Env = z.infer<typeof envSchema>;

