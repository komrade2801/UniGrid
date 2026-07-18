import { useCan } from "@/hooks/use-permissions";
import type { ReactNode } from "react";

interface PermissionGateProps {
  permission: string;
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * Компонент для условного рендеринга на основе разрешений
 */
export function PermissionGate({
  permission,
  children,
  fallback = null,
}: PermissionGateProps) {
  const can = useCan(permission);
  return <>{can ? children : fallback}</>;
}







