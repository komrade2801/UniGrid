import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import {
  listActivitiesHandler,
  getActivityHandler,
  createActivityHandler,
  updateActivityHandler,
  deleteActivityHandler,
  archiveActivityHandler,
} from "./handlers.js";

const activitiesRoutes = new Hono()
  .get("/", authMiddleware, listActivitiesHandler)
  .get("/:id", authMiddleware, getActivityHandler)
  .post("/", authMiddleware, createActivityHandler)
  .patch("/:id", authMiddleware, updateActivityHandler)
  .delete("/:id", authMiddleware, deleteActivityHandler)
  .post("/:id/archive", authMiddleware, archiveActivityHandler);

export default activitiesRoutes;
