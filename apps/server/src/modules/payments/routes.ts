import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../lib/types.js";
import { authMiddleware } from "../../middleware/auth.js";
import {
  createPaymentIntentHandler,
  devSimulatePaymentHandler,
  exportAdminPaymentsCsvHandler,
  getAdminPaymentsHandler,
  getParentPaymentsOverviewHandler,
  getParentStudentsHandler,
  sbpWebhookHandler,
} from "./handlers.js";
import { createPaymentIntentDto, devSimulatePaymentDto } from "./dto.js";

export const paymentsRoutes = new Hono<AppEnv>()
  // Parent / student overview
  .get("/parent/students", authMiddleware, getParentStudentsHandler)
  .get("/parent/overview", authMiddleware, getParentPaymentsOverviewHandler)
  // Admin list & export
  .get("/admin", authMiddleware, getAdminPaymentsHandler)
  .get("/export", authMiddleware, exportAdminPaymentsCsvHandler)
  // Create intent (parent flow)
  .post("/intents", authMiddleware, zValidator("json", createPaymentIntentDto), createPaymentIntentHandler)
  // Dev helper (no real bank required)
  .post("/dev/simulate", authMiddleware, zValidator("json", devSimulatePaymentDto), devSimulatePaymentHandler)
  // Webhook from SBP provider (no authMiddleware)
  .post("/sbp/webhook", sbpWebhookHandler);


