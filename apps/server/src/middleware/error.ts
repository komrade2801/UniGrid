import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";
import { env } from "../lib/env";

/**
 * Универсальный обработчик ошибок
 */
export const errorHandler: ErrorHandler = (err, c) => {
  // Обработка HTTPException (из Hono)
  if (err instanceof HTTPException) {
    return c.json(
      {
        message: err.message,
      },
      err.status
    );
  }

  // Обработка ошибок валидации Zod
  if (err instanceof ZodError) {
    return c.json(
      {
        error: "Ошибка валидации",
        details: err.errors,
      },
      400
    );
  }

  // Обработка ошибок БД и других ошибок
  const status = 500;
  const message =
    env.NODE_ENV === "development"
      ? err.message || "Внутренняя ошибка сервера"
      : "Внутренняя ошибка сервера";

  // Логирование ошибок в development
  if (env.NODE_ENV === "development") {
    console.error("❌ Ошибка:", err);
  }

  return c.json(
    {
      message,
    },
    status
  );
};

