import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import type { AppEnv } from "../../lib/types.js";
import {
  getUnreadCountHandler,
  listInAppNotificationsHandler,
  markAllReadHandler,
  markNotificationReadHandler,
} from "./handlers.js";

export const inAppNotificationsRoutes = new Hono<AppEnv>()
  .get("/", authMiddleware, listInAppNotificationsHandler)
  .get("/unread-count", authMiddleware, getUnreadCountHandler)
  .patch("/:id/read", authMiddleware, markNotificationReadHandler)
  .patch("/read-all", authMiddleware, markAllReadHandler);

