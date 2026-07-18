import { z } from "zod";
import { insertParticipantGroupSchema } from "@shared/schema";

export const createCohortDto = insertParticipantGroupSchema.pick({
  name: true,
  type: true,
  description: true,
  tags: true,
  isArchived: true,
});

export const updateCohortDto = createCohortDto.partial();
