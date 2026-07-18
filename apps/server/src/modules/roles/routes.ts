import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import * as handlers from "./handlers.js";

/**
 * Роуты для работы с ролями
 */
export const rolesRoutes = new Hono()
  .get("/", authMiddleware, handlers.listRolesHandler)
  .get("/public", handlers.listPublicRolesHandler)
  .get("/:id", authMiddleware, handlers.getRoleHandler)
  .patch("/:id", authMiddleware, handlers.updateRoleHandler);

