import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import {
  listEventsHandler,
  getEventHandler,
  createEventHandler,
  updateEventHandler,
  deleteEventHandler,
  removeEventAttendeeHandler,
} from "./handlers.js";

export const eventRoutes = new Hono()
  .get("/", authMiddleware, listEventsHandler)
  .get("/:id", authMiddleware, getEventHandler)
  .post("/", authMiddleware, createEventHandler)
  .patch("/:id", authMiddleware, updateEventHandler)
  .delete("/:id", authMiddleware, deleteEventHandler)
  .delete("/:id/attendees/:studentId", authMiddleware, removeEventAttendeeHandler);
