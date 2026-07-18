import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import * as handlers from "./handlers.js";

/**
 * Роуты для управления локациями
 */
export const locationRoutes = new Hono()
  .get("/", authMiddleware, handlers.listLocationsHandler)
  .post("/", authMiddleware, handlers.createLocationHandler)
  .get("/:id", authMiddleware, handlers.getLocationHandler)
  .put("/:id", authMiddleware, handlers.updateLocationHandler)
  .delete("/:id", authMiddleware, handlers.deleteLocationHandler)
  .post("/:id/archive", authMiddleware, handlers.archiveLocationHandler);

