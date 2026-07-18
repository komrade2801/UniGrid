import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { authMiddleware } from "../../middleware/auth.js";
import type { AppEnv } from "../../lib/types.js";
import * as handlers from "./handlers.js";
import { updateOrganizationSettingsDto } from "./dto.js";

/**
 * Роуты для управления организацией
 */
export const organizationsRoutes = new Hono<AppEnv>()
  .get("/", authMiddleware, handlers.getOrganizationHandler)
  .patch("/", authMiddleware, zValidator("json", updateOrganizationSettingsDto), async (c) => {
    return handlers.updateOrganizationHandler(c);
  });
