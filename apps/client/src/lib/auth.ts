/**
 * Утилиты для работы с токеном аутентификации
 */

const TOKEN_KEY = "auth_token";

/**
 * Получение токена из localStorage
 */
export function getToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * Сохранение токена в localStorage
 */
export function setToken(token: string): void {
  if (typeof window === "undefined") {
    return;
  }
  localStorage.setItem(TOKEN_KEY, token);
}

/**
 * Удаление токена из localStorage
 */
export function removeToken(): void {
  if (typeof window === "undefined") {
    return;
  }
  localStorage.removeItem(TOKEN_KEY);
}

/**
 * Простая проверка валидности токена
 * Проверяет наличие токена и его базовую структуру (не пустой)
 * Опционально можно добавить декодирование JWT payload для проверки срока действия
 */
export function isTokenValid(token: string | null): boolean {
  if (!token || token.trim().length === 0) {
    return false;
  }

  // Базовая проверка структуры JWT (должен содержать 3 части, разделенные точками)
  const parts = token.split(".");
  if (parts.length !== 3) {
    return false;
  }

  // Опционально: декодирование payload для проверки срока действия
  try {
    const payload = JSON.parse(atob(parts[1]));
    const exp = payload.exp;
    
    if (exp) {
      // Проверка срока действия токена
      const currentTime = Math.floor(Date.now() / 1000);
      if (exp < currentTime) {
        return false;
      }
    }
  } catch (error) {
    // Если не удалось декодировать payload, считаем токен невалидным
    return false;
  }

  return true;
}

