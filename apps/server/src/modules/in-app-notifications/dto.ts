import { z } from "zod";

export const listInAppNotificationsQueryDto = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50).optional(),
  offset: z.coerce.number().int().min(0).default(0).optional(),
  unreadOnly: z.coerce.boolean().optional(),
});

export type ListInAppNotificationsQueryDto = z.infer<typeof listInAppNotificationsQueryDto>;

