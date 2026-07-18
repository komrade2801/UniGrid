import type { Context } from "hono";

/**
 * Типы для контекста Hono
 */

/**
 * Пользователь из JWT токена
 */
export interface AuthUser {
  userId: string;
  organizationId: string;
}

/**
 * Тип для Variables в контексте Hono
 */
export interface AppVariables {
  user?: AuthUser;
}

/**
 * Тип Env для Hono приложения
 */
export type AppEnv = {
  Variables: AppVariables;
};

/**
 * Расширенный контекст Hono с пользователем
 */
export type AppContext = Context<AppEnv>;

