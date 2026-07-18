import { z } from "zod";
import { loginIdentifierSchema } from "@shared/schema";

/**
 * DTO схемы для Auth модуля
 */

/**
 * Схема валидации для входа в систему.
 * identifier — логин, email или телефон (единое поле входа, как в типичных сервисах).
 */
export const loginDto = z.object({
  identifier: loginIdentifierSchema,
  password: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
});

export type LoginDto = z.infer<typeof loginDto>;

/**
 * Response типы (TypeScript, не Zod)
 */
import type { User } from "@shared/schema";
import type { Organization } from "@shared/schema";

/**
 * Ответ при успешной авторизации
 */
export interface AuthResponse {
  token: string;
  user: User;
}

import type { RolePermissions } from "@shared/schema";

/**
 * Ответ с профилем пользователя и списком организаций
 */
export interface UserProfileResponse {
  user: User;
  memberId: string | null; // ID текущего участника в активной организации
  organizations: Array<{
    id: string;
    name: string;
    roleId: string | null;
    roleName: string | null;
    isActive: boolean;
  }>;
  effectivePermissions: RolePermissions | null;
}

