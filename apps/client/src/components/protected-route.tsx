import { Route, useLocation } from "wouter";
import { useCan } from "@/hooks/use-permissions";
import { useEffect } from "react";
import type { ComponentType } from "react";

interface ProtectedRouteProps {
  path: string;
  component: ComponentType<any>;
  permission: string;
  fallback?: string;
}

/**
 * Компонент для защиты маршрутов на основе разрешений
 * Проверяет наличие разрешения у пользователя перед отображением страницы
 * Если разрешение отсутствует, перенаправляет на fallback страницу (по умолчанию /unauthorized)
 */
export function ProtectedRoute({
  path,
  component: Component,
  permission,
  fallback = "/unauthorized",
}: ProtectedRouteProps) {
  const can = useCan(permission);
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!can) {
      setLocation(fallback);
    }
  }, [can, fallback, setLocation]);

  if (!can) {
    return null;
  }

  return <Route path={path} component={Component} />;
}

