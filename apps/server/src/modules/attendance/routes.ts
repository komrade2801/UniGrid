import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import {
  getEventAttendanceHandler,
  saveEventAttendanceHandler,
  updateAttendanceHandler,
  getAttendanceHistoryHandler,
  reportAttendanceHandler,
} from "./handlers.js";

export const attendanceRoutes = new Hono()
  // Получить посещаемость события
  .get("/events/:id/attendance", authMiddleware, getEventAttendanceHandler)
  // Сохранить посещаемость события (массовое обновление)
  .post("/events/:id/attendance", authMiddleware, saveEventAttendanceHandler)
  // Обновить одну запись посещаемости
  .patch("/:id", authMiddleware, updateAttendanceHandler)
  // Репорт от ученика/родителя по конкретной записи посещаемости
  .post("/:id/report", authMiddleware, reportAttendanceHandler)
  // История посещаемости
  .get("/history", authMiddleware, getAttendanceHistoryHandler);
