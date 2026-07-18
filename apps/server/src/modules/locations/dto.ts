import { z } from "zod";
import { locationMetadataSchema } from "@shared/schema";

/**
 * DTO для создания локации
 */
export const createLocationDto = z.object({
  name: z.string().min(1, "Название локации обязательно"),
  metadata: locationMetadataSchema.optional(),
});

export type CreateLocationDto = z.infer<typeof createLocationDto>;

/**
 * DTO для обновления локации
 */
export const updateLocationDto = z.object({
  name: z.string().min(1).optional(),
  metadata: locationMetadataSchema.optional(),
});

export type UpdateLocationDto = z.infer<typeof updateLocationDto>;

