import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { errorHandler } from "./middleware/error";
import type { AppEnv } from "./lib/types";
import { env } from "./lib/env";
import { authRoutes } from "./modules/auth/routes";
import { organizationMembersRoutes, publicRoutes } from "./modules/organization-members/index.js";
import { rolesRoutes } from "./modules/roles/index.js";
import { locationRoutes } from "./modules/locations/index.js";
import { activitiesRoutes } from "./modules/activities/index.js";
import { cohortsRoutes } from "./modules/cohorts/index.js";
import { assignmentsRoutes } from "./modules/assignments/index.js";
import { eventRoutes } from "./modules/events/index.js";
import { attendanceRoutes } from "./modules/attendance/index.js";
import { notificationsRoutes } from "./modules/notifications/index.js";
import { telegramRoutes } from "./modules/telegram/index.js";
import { maxRoutes } from "./modules/max/index.js";
import { profileRoutes } from "./modules/profile/index.js";
import { inAppNotificationsRoutes } from "./modules/in-app-notifications/index.js";
import { reportsRoutes } from "./modules/reports/index.js";
import { paymentsRoutes } from "./modules/payments/index.js";
import { organizationsRoutes } from "./modules/organizations/index.js";

/**
 * Создание Hono приложения с типизацией контекста
 */

export function createApp() {
  // CORS: в production CORS_ORIGIN обязателен (проверяется в env.ts при старте)
  const corsOrigins =
    env.NODE_ENV === "production"
      ? [env.CORS_ORIGIN!]
      : ["http://localhost:5173", "http://127.0.0.1:5173"];

  // ВАЖНО: для Hono RPC клиента (hc<App>) нужна типизированная schema.
  // Тип schema "накапливается" в цепочке вызовов; если вызывать app.route(...) без chain,
  // TS часто оставляет schema пустой, и на фронте `client` становится `unknown`.
  const app = new Hono<AppEnv>()
    .use(
      "*",
      cors({
        origin: corsOrigins,
        credentials: true,
      })
    )
    .get("/health", (c) => {
      return c.json({ status: "ok", timestamp: new Date().toISOString() });
    })
    .route("/api/auth", authRoutes)
    .route("/api/participants", organizationMembersRoutes)
    .route("/api/public", publicRoutes)
    .route("/api/roles", rolesRoutes)
    .route("/api/locations", locationRoutes)
    .route("/api/activities", activitiesRoutes)
    .route("/api/cohorts", cohortsRoutes)
    .route("/api/assignments", assignmentsRoutes)
    .route("/api/events", eventRoutes)
    .route("/api/attendance", attendanceRoutes)
    .route("/api/notifications", notificationsRoutes)
    .route("/api/telegram", telegramRoutes)
    .route("/api/max", maxRoutes)
    .route("/api/profile", profileRoutes)
    .route("/api/in-app-notifications", inAppNotificationsRoutes)
    .route("/api/reports", reportsRoutes)
    .route("/api/payments", paymentsRoutes)
    .route("/api/organizations", organizationsRoutes);

  // Логирование запросов в development (не влияет на schema)
  if (env.NODE_ENV === "development") {
    app.use("*", logger());
  }

  // Error handler должен быть последним
  app.onError(errorHandler);

  return app;
}

/**
 * Тип приложения для экспорта (для RPC типизации на клиенте)
 */
export type App = ReturnType<typeof createApp>;

