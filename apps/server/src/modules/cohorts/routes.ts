import { Hono } from "hono";
import { authMiddleware } from "../../middleware/auth.js";
import {
  listCohortsHandler,
  getCohortHandler,
  getCohortMembersHandler,
  createCohortHandler,
  updateCohortHandler,
  deleteCohortHandler,
  archiveCohortHandler,
  addCohortMembersHandler,
  removeCohortMemberHandler,
  getAvailableMembersHandler,
} from "./handlers.js";

const cohortsRoutes = new Hono()
  .get("/", authMiddleware, listCohortsHandler)
  .get("/:id", authMiddleware, getCohortHandler)
  .get("/:id/members", authMiddleware, getCohortMembersHandler)
  .get("/:id/available-members", authMiddleware, getAvailableMembersHandler)
  .post("/", authMiddleware, createCohortHandler)
  .post("/:id/members", authMiddleware, addCohortMembersHandler)
  .patch("/:id", authMiddleware, updateCohortHandler)
  .delete("/:id", authMiddleware, deleteCohortHandler)
  .delete("/:id/members/:memberId", authMiddleware, removeCohortMemberHandler)
  .post("/:id/archive", authMiddleware, archiveCohortHandler);

export default cohortsRoutes;
