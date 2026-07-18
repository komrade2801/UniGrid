import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import {
  getAttendanceReportHandler,
  getEventsReportHandler,
  getLocationsReportHandler,
  getTrainersReportHandler,
  getGroupsReportHandler,
  getPaymentsReportHandler,
  getAthletesReportHandler,
} from "./handlers.js";

export const reportsRoutes = new Hono()
  .get("/attendance", authMiddleware, getAttendanceReportHandler)
  .get("/events", authMiddleware, getEventsReportHandler)
  .get("/locations", authMiddleware, getLocationsReportHandler)
  .get("/trainers", authMiddleware, getTrainersReportHandler)
  .get("/groups", authMiddleware, getGroupsReportHandler)
  .get("/payments", authMiddleware, getPaymentsReportHandler)
  .get("/athletes", authMiddleware, getAthletesReportHandler);
