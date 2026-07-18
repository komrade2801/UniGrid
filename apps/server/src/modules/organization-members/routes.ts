import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import * as handlers from "./handlers.js";

/**
 * Роуты для управления членами организации
 */
export const organizationMembersRoutes = new Hono()
  .get("/", authMiddleware, handlers.listMembersHandler)
  .post("/", authMiddleware, handlers.createMemberHandler)
  .get("/:id", authMiddleware, handlers.getMemberHandler)
  .put("/:id", authMiddleware, handlers.updateMemberHandler)
  .delete("/:id", authMiddleware, handlers.deleteMemberHandler)
  .post("/:id/deactivate", authMiddleware, handlers.deactivateMemberHandler)
  .post("/:id/anonymize", authMiddleware, handlers.anonymizeMemberHandler);

/**
 * Публичные роуты (без авторизации)
 */
export const publicRoutes = new Hono()
  .post("/register", handlers.publicRegisterHandler);