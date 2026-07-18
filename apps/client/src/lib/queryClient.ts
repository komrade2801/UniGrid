import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { getToken } from "./auth";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    let errorMessage = res.statusText;
    let errorData: any = null;
    
    try {
      const text = await res.text();
      if (text) {
        errorData = JSON.parse(text);
        // Извлекаем message из ответа, если он есть
        errorMessage = errorData?.message || errorData?.error || text;
      }
    } catch {
      // Если не удалось распарсить JSON, используем статус текст
      errorMessage = res.statusText;
    }
    
    const error: any = new Error(errorMessage);
    error.status = res.status;
    error.response = { status: res.status, data: errorData };
    error.data = errorData;
    throw error;
  }
}

export async function apiRequest(
  url: string,
  options?: { method?: string; body?: string | unknown },
): Promise<Response>;
export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response>;
export async function apiRequest(
  urlOrMethod: string,
  optionsOrUrl?: { method?: string; body?: string | unknown } | string,
  data?: unknown | undefined,
): Promise<Response> {
  let method: string;
  let url: string;
  let body: string | undefined;

  // Проверяем, используется ли новая сигнатура (url, options) или старая (method, url, data)
  if (typeof optionsOrUrl === "object" || (optionsOrUrl === undefined && data === undefined)) {
    // Новая сигнатура: apiRequest(url, { method, body })
    url = urlOrMethod;
    const options = optionsOrUrl as { method?: string; body?: string | unknown } | undefined;
    method = options?.method || "GET";
    if (options?.body) {
      body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    }
  } else {
    // Старая сигнатура: apiRequest(method, url, data)
    method = urlOrMethod;
    url = optionsOrUrl as string;
    body = data ? JSON.stringify(data) : undefined;
  }

  const token = getToken();
  const headers: Record<string, string> = body ? { "Content-Type": "application/json" } : {};
  
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method,
    headers,
    body,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const token = getToken();
    const headers: Record<string, string> = {};
    
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch(queryKey.join("/") as string, {
      headers,
      credentials: "include",
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
