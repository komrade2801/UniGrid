import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { jwtVerify } from "jose";
import { env } from "../lib/env";
import type { AuthUser } from "../lib/types";
import { getMemberIdByUserAndOrg } from "../lib/access-control";

/**
 * JWT Middleware для проверки авторизации
 * Извлекает токен из заголовка Authorization, валидирует его
 * и добавляет userId и organizationId в контекст
 */
export const authMiddleware: MiddlewareHandler = async (c, next) => {
  // Извлечение токена из заголовка Authorization
  const authHeader = c.req.header("Authorization");
  const isDev = env.NODE_ENV === "development";

  if (isDev) {
    console.log(`[Auth Middleware] ${c.req.method} ${c.req.path}`);
  }

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    if (isDev) {
      console.warn(`[Auth Middleware] Токен не предоставлен для ${c.req.path}`);
    }
    throw new HTTPException(401, { message: "Токен не предоставлен" });
  }

  const token = authHeader.substring(7); // Убираем "Bearer "

  try {
    // Валидация токена
    const secret = new TextEncoder().encode(env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);

    // Извлечение userId и organizationId из payload
    const userId = payload.userId as string;
    const organizationId = payload.organizationId as string;

    if (!userId || !organizationId) {
      console.error(`[Auth Middleware] Невалидный токен - отсутствуют userId или organizationId`);
      throw new HTTPException(401, { message: "Невалидный токен" });
    }

    if (isDev) {
      console.log(`[Auth Middleware] ✅ Успешная авторизация - userId: ${userId}, orgId: ${organizationId}`);
    }

    // Получаем memberId из таблицы organization_members
    const memberId = await getMemberIdByUserAndOrg(userId, organizationId);

    if (!memberId) {
      if (isDev) {
        console.error(`[Auth Middleware] Member не найден для userId: ${userId}, organizationId: ${organizationId}`);
      }
      throw new HTTPException(403, { message: "Пользователь не является членом организации" });
    }

    if (isDev) {
      console.log(`[Auth Middleware] MemberId найден: ${memberId}`);
    }

    // Добавление пользователя в контекст
    const user: AuthUser = {
      userId,
      organizationId,
    };
    c.set("user", user);
    c.set("userId", userId);
    c.set("organizationId", organizationId);
    c.set("memberId", memberId);

    await next();
  } catch (error) {
    if (error instanceof HTTPException) {
      throw error;
    }
    console.error(`[Auth Middleware] Ошибка валидации токена:`, error);
    throw new HTTPException(401, { message: "Невалидный токен" });
  }
};

