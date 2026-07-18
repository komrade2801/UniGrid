import { useRole } from "@/hooks/use-permissions";
import type { ReactNode } from "react";

interface RoleBasedContentProps {
  /**
   * Список ролей, которым доступен контент
   * Например: ["Owner", "Admin"]
   */
  roles: string[];
  /**
   * Контент, который будет отображен если роль совпадает
   */
  children: ReactNode;
  /**
   * Опциональный fallback контент, если роль не совпадает
   */
  fallback?: ReactNode;
}

/**
 * Компонент для условного рендеринга блоков в зависимости от роли пользователя
 * 
 * Используется когда нужно показать/скрыть контент на основе роли,
 * а не конкретного разрешения (для этого есть PermissionGate)
 * 
 * @example
 * ```tsx
 * <RoleBasedContent roles={["Owner", "Admin"]}>
 *   <AdminPanel />
 * </RoleBasedContent>
 * ```
 * 
 * @example
 * ```tsx
 * <RoleBasedContent 
 *   roles={["Trainer"]} 
 *   fallback={<p>Только для тренеров</p>}
 * >
 *   <TrainerTools />
 * </RoleBasedContent>
 * ```
 */
export function RoleBasedContent({
  roles,
  children,
  fallback = null,
}: RoleBasedContentProps) {
  const currentRole = useRole();

  // Если роль не загружена, не показываем ничего
  if (!currentRole) {
    return <>{fallback}</>;
  }

  // Проверяем, есть ли текущая роль в списке разрешенных
  const hasAccess = roles.includes(currentRole);

  return <>{hasAccess ? children : fallback}</>;
}

