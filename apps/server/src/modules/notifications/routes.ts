import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { authMiddleware } from "../../middleware/auth.js";
import type { AppEnv } from "../../lib/types.js";
import {
  getNotificationsHistoryHandler,
  getNotificationsSettingsHandler,
  getNotificationGroupsHandler,
  sendNotificationHandler,
  updateNotificationsSettingsHandler,
} from "./handlers.js";
import { sendNotificationDto, updateNotificationsSettingsDto } from "./dto.js";

export const notificationsRoutes = new Hono<AppEnv>()
  .post("/send", authMiddleware, zValidator("json", sendNotificationDto), async (c) => {
    // zValidator уже положил валидированное тело в c.req.valid("json"),
    // но handlers в проекте часто читают raw json; оставляем консистентно.
    return sendNotificationHandler(c);
  })
  .get("/groups", authMiddleware, async (c) => {
    return getNotificationGroupsHandler(c);
  })
  .get("/history", authMiddleware, getNotificationsHistoryHandler)
  .get("/settings", authMiddleware, getNotificationsSettingsHandler)
  .patch("/settings", authMiddleware, zValidator("json", updateNotificationsSettingsDto), async (c) => {
    return updateNotificationsSettingsHandler(c);
  });


