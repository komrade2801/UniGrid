import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import {
  listAssignmentsHandler,
  createAssignmentHandler,
  deleteAssignmentHandler,
} from "./handlers.js";

const assignmentsRoutes = new Hono();

assignmentsRoutes.get("/", authMiddleware, listAssignmentsHandler);
assignmentsRoutes.post("/", authMiddleware, createAssignmentHandler);
assignmentsRoutes.delete("/:id", authMiddleware, deleteAssignmentHandler);

export default assignmentsRoutes;
