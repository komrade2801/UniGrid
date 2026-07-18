import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import * as handlers from "./handlers.js";

/**
 * Роуты для управления персоналом локаций
 * Монтируются как /api/locations/:locationId/staff
 */
export const locationStaffRoutes = new Hono()
  .get("/", authMiddleware, handlers.getLocationStaffHandler)
  .post("/", authMiddleware, handlers.assignStaffToLocationHandler)
  .delete("/:staffId", authMiddleware, handlers.removeStaffFromLocationHandler);

