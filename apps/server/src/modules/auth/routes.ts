import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { loginHandler, meHandler } from "./handlers";
import { loginDto } from "./dto";
import { authMiddleware } from "../../middleware/auth";
import type { AppEnv } from "../../lib/types";

/**
 * Роутер для Auth модуля
 */
export const authRoutes = new Hono<AppEnv>()
  // POST /auth/login - вход в систему
  .post(
    "/login",
    zValidator("json", loginDto),
    async (c) => {
      const body = c.req.valid("json");
      return loginHandler(c, body);
    }
  )
  // GET /auth/me - получение текущего пользователя (защищен auth middleware)
  .get("/me", authMiddleware, meHandler);

