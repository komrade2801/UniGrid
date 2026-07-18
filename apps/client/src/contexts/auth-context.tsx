import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useMeQuery, useLoginMutation } from "@/hooks/useAuthQueries";
import { removeToken, getToken, isTokenValid } from "@/lib/auth";
import { queryClient } from "@/lib/queryClient";
import type { UserProfileResponse } from "../../../server/src/modules/auth/dto";
import type { User } from "@shared/schema";

interface AuthContextType {
  user: User | null;
  userProfile: UserProfileResponse | null;
  isLoading: boolean;        // Only true during initial check
  isLoggingIn: boolean;      // True during login attempt
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [, setLocation] = useLocation();
  const [shouldFetch, setShouldFetch] = useState(false);

  // Проверяем наличие токена при инициализации и загружаем данные пользователя
  useEffect(() => {
    const token = getToken();
    if (token && isTokenValid(token)) {
      setShouldFetch(true);
    }
  }, []);

  // Запрос данных пользователя
  const { data: userProfile, isLoading, error } = useMeQuery({
    enabled: shouldFetch,
  });

  // Обработка ошибок при проверке токена
  useEffect(() => {
    if (error) {
      const errorStatus = (error as any).status;
      // Обрабатываем только 401 (неавторизован) - это нормальная ситуация
      // Другие ошибки (500, network errors) игнорируем, чтобы не мешать работе публичных страниц
      if (errorStatus === 401) {
        // Тихо очищаем токен и сбрасываем состояние
        // Редирект произойдет автоматически через isAuthenticated
        removeToken();
        setShouldFetch(false);
        queryClient.removeQueries({ queryKey: ["auth", "me"] });
      } else if (errorStatus >= 500 || !errorStatus) {
        // Ошибки сервера или сетевые ошибки - просто отключаем запросы
        setShouldFetch(false);
        queryClient.removeQueries({ queryKey: ["auth", "me"] });
      }
    }
  }, [error]);

  // Мутация для входа
  const loginMutation = useLoginMutation();

  const login = async (identifier: string, password: string): Promise<void> => {
    try {
      // Очищаем старый токен перед попыткой входа
      removeToken();
      setShouldFetch(false);
      
      // Пытаемся войти (identifier — логин, email или телефон)
      await loginMutation.mutateAsync({ identifier, password });
      
      // После успешного входа включаем запрос данных пользователя
      setShouldFetch(true);
      // Обновляем данные пользователя через invalidateQueries
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    } catch (error) {
      // При ошибке убеждаемся, что не загружаем данные пользователя
      setShouldFetch(false);
      // Ошибка будет обработана в компоненте формы
      throw error;
    }
  };

  const logout = useCallback(() => {
    // Очищаем токен
    removeToken();
    // Сбрасываем кэш QueryClient
    queryClient.clear();
    // Отключаем запрос данных пользователя
    setShouldFetch(false);
    // Редирект на страницу логина
    setLocation("/login");
  }, [setLocation]);

  const value: AuthContextType = {
    user: userProfile?.user ?? null,
    userProfile: userProfile ?? null,
    isLoading: isLoading,
    isLoggingIn: loginMutation.isPending,
    isAuthenticated: !!userProfile?.user && !error,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

