import { z } from "zod";

/**
 * Схема обновления роли (только permissionsConfig).
 * Структура: { [sectionKey]: { [permissionKey]: boolean | string } }
 */
export const updateRoleDto = z.object({
  permissionsConfig: z.record(
    z.string(),
    z.record(z.string(), z.union([z.boolean(), z.string()]))
  ),
});

export type UpdateRoleDto = z.infer<typeof updateRoleDto>;
