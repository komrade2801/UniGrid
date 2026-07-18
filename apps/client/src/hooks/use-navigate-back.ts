import { useLocation } from "wouter";

/**
 * Хук для умной навигации назад
 * Использует browser history для возврата на предыдущую страницу.
 * Если истории навигации нет (страница открыта напрямую), переходит на fallback путь.
 * 
 * @param fallback - Путь для возврата, если нет истории навигации (по умолчанию "/calendar")
 * @returns Функция для навигации назад
 */
export function useNavigateBack(fallback: string = "/calendar") {
  const [, setLocation] = useLocation();

  const goBack = () => {
    // В SPA клиентская навигация (pushState) увеличивает history.length,
    // и history.back() корректно вернёт на предыдущий маршрут.
    // Не используем document.referrer — он не обновляется при SPA-навигации.
    if (window.history.length > 1) {
      window.history.back();
    } else {
      setLocation(fallback);
    }
  };

  return goBack;
}
