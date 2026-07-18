import { useMutation, useQuery } from "@tanstack/react-query";
import { client } from "@/lib/api";
import { setToken } from "@/lib/auth";
import type { AuthResponse, UserProfileResponse } from "../../../server/src/modules/auth/dto";

/**
 * Хук для входа в систему
 */
export function useLoginMutation() {
  return useMutation({
    mutationFn: async (data: { identifier: string; password: string }) => {
      const response = await client.api.auth.login.$post({
        json: data,
      });

      if (!response.ok) {
        // Парсим ответ от сервера для получения сообщения об ошибке
        let errorMessage = "Ошибка входа в систему";
        
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorData.message || errorMessage;
        } catch {
          // Если не удалось распарсить JSON, используем текст
          try {
            const errorText = await response.text();
            if (errorText) {
              errorMessage = errorText;
            }
          } catch {
            // Используем дефолтное сообщение в зависимости от статуса
            if (response.status === 401) {
              errorMessage = "Неверный логин, email, телефон или пароль";
            } else if (response.status === 403) {
              errorMessage = "Доступ запрещен";
            } else if (response.status >= 500) {
              errorMessage = "Ошибка сервера. Попробуйте позже";
            }
          }
        }
        
        throw new Error(errorMessage);
      }

      const result: AuthResponse = await response.json();
      
      // Сохраняем токен при успешном входе
      if (result.token) {
        setToken(result.token);
      }

      return result;
    },
  });
}

/**
 * Хук для получения данных текущего пользователя
 */
export function useMeQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["auth", "me"],
    queryFn: async (): Promise<UserProfileResponse> => {
      const response = await client.api.auth.me.$get();

      if (!response.ok) {
        if (response.status === 401) {
          // Помечаем ошибку как 401 для обработки в AuthContext
          const error = new Error("Не авторизован");
          (error as any).status = 401;
          throw error;
        }
        // Для других ошибок (500, network errors и т.д.) также помечаем статус
        let errorMessage = "Ошибка получения данных пользователя";
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
        } catch {
          try {
            errorMessage = await response.text() || errorMessage;
          } catch {
            // Используем дефолтное сообщение
          }
        }
        const error = new Error(errorMessage);
        (error as any).status = response.status;
        throw error;
      }

      return await response.json();
    },
    retry: false,
    enabled: options?.enabled !== false, // По умолчанию enabled: true
  });
}

