import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import type { AppEnv } from "../../lib/types.js";
import {
  botAttendanceResponseHandler,
  botLinkHandler,
  botPreferencesHandler,
  botRevokeHandler,
  botStatusHandler,
  createMaxLinkHandler,
  getMaxStatusHandler,
} from "./handlers.js";

export const maxRoutes = new Hono<AppEnv>()
  .get("/status", authMiddleware, getMaxStatusHandler)
  .post("/link", authMiddleware, createMaxLinkHandler)
  // Endpoints для TS-бота MAX (без user auth, защита секретом в заголовке)
  .post("/bot/link", botLinkHandler)
  .post("/bot/status", botStatusHandler)
  .post("/bot/preferences", botPreferencesHandler)
  .post("/bot/revoke", botRevokeHandler)
  .post("/bot/attendance-response", botAttendanceResponseHandler);


