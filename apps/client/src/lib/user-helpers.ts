import type { UserProfileResponse } from "../../../server/src/modules/auth/dto";
import type { UserRole } from "@/components/app-sidebar";

/**
 * Маппинг названий ролей из БД на типы UserRole
 */
const ROLE_NAME_MAPPING: Record<string, UserRole> = {
  "Owner": "owner",
  "Admin": "admin",
  "Trainer": "trainer",
  "Parent": "parent",
  "Student": "student",
};

/**
 * Определение роли пользователя из данных профиля
 */
export function getUserRole(userProfile: UserProfileResponse | null): UserRole {
  if (!userProfile || !userProfile.organizations || userProfile.organizations.length === 0) {
    return "owner"; // По умолчанию
  }

  // Берем первую активную организацию
  const activeOrg = userProfile.organizations.find((org) => org.isActive);
  if (!activeOrg) {
    return "owner"; // По умолчанию
  }

  // Получаем роль из roleName
  if (activeOrg.roleName && ROLE_NAME_MAPPING[activeOrg.roleName]) {
    return ROLE_NAME_MAPPING[activeOrg.roleName];
  }

  // Если roleName не найден, возвращаем owner по умолчанию
  return "owner";
}

/**
 * Получение имени пользователя
 */
export function getUserName(userProfile: UserProfileResponse | null): string {
  if (!userProfile || !userProfile.user) {
    return "Пользователь";
  }

  return userProfile.user.fullName || userProfile.user.email || "Пользователь";
}

