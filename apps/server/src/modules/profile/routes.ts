import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { authMiddleware } from "../../middleware/auth.js";
import type { AppEnv } from "../../lib/types.js";
import { getMyChildrenHandler, 
  updateMyNotificationPreferencesHandler,
  updateMyMenuVisibilityHandler,
  updateMyProfileHandler,
  changeMyPasswordHandler 
} from "./handlers.js";
import { 
  updateMyNotificationPreferencesDto,
  updateMenuVisibilityDto,
  updateMyProfileDto,
  changeMyPasswordDto 
} from "./dto.js";

export const profileRoutes = new Hono<AppEnv>()
  .get("/children", authMiddleware, getMyChildrenHandler)
  
  .patch(
      "/notification-preferences",
      authMiddleware,
      zValidator("json", updateMyNotificationPreferencesDto),
      updateMyNotificationPreferencesHandler
    )
  .patch(
    "/menu-visibility",
    authMiddleware,
    zValidator("json", updateMenuVisibilityDto),
    updateMyMenuVisibilityHandler
  )
  .patch(
    "/",
    authMiddleware,
    zValidator("json", updateMyProfileDto),
    updateMyProfileHandler
  )
  .patch(
    "/password",
    authMiddleware,
    zValidator("json", changeMyPasswordDto),
    changeMyPasswordHandler
  );

