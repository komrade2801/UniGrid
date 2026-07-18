import { hc } from "hono/client";
import type { App } from "../../../server/src/app";
import { getToken } from "./auth";

/**
 * Hono RPC клиент для типизированных запросов к API
 * Базовый URL пустой, т.к. роуты уже включают /api префикс
 */
const honoClient = hc<App>("", {
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    // Получаем токен из localStorage
    const token = getToken();

    // Добавляем заголовок Authorization, если токен есть
    const headers = new Headers(init?.headers);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    // Выполняем запрос с обновленными заголовками
    return fetch(input, {
      ...init,
      headers,
      credentials: "include",
    });
  },
});

export const client: typeof honoClient = honoClient;

