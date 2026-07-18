import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import type { AppEnv } from "../../lib/types.js";
import {
  botAttendanceResponseHandler,
  botLinkHandler,
  botPreferencesHandler,
  botRevokeHandler,
  botStatusHandler,
  createTelegramLinkHandler,
  getTelegramStatusHandler,
  telegramWebhookHandler,
} from "./handlers.js";

export const telegramRoutes = new Hono<AppEnv>()
  .get("/status", authMiddleware, getTelegramStatusHandler)
  .post("/link", authMiddleware, createTelegramLinkHandler)
  // Endpoints для Python-бота (без user auth, защита секретом в заголовке)
  .post("/bot/link", botLinkHandler)
  .post("/bot/status", botStatusHandler)
  .post("/bot/preferences", botPreferencesHandler)
  .post("/bot/revoke", botRevokeHandler)
  .post("/bot/attendance-response", botAttendanceResponseHandler)
  // Вебхук Telegram должен быть публичным (без auth). Защищаем секретом в URL.
  .post("/webhook/:secret", telegramWebhookHandler);


