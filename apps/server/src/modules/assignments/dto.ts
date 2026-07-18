import { z } from "zod";
import { insertActivityAssignmentSchema } from "@shared/schema";

export const createAssignmentDto = insertActivityAssignmentSchema.pick({
  activityId: true,
  memberId: true,
  participantGroupId: true,
}).refine(data => data.memberId || data.participantGroupId, {
  message: "Either memberId or participantGroupId must be provided",
});

export const deleteAssignmentDto = z.object({
  id: z.string().uuid(),
});
