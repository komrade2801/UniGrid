import type { App } from "../../src/app";

/**
 * Выполнение тестового запроса к приложению
 */
export async function testRequest(
  app: App,
  options: {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    path: string;
    headers?: Record<string, string>;
    body?: unknown;
  }
) {
  const url = new URL(options.path, "http://localhost");
  
  const request = new Request(url.toString(), {
    method: options.method,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  
  const response = await app.fetch(request);
  
  let responseData: unknown;
  const contentType = response.headers.get("content-type");
  
  if (contentType?.includes("application/json")) {
    responseData = await response.json();
  } else {
    responseData = await response.text();
  }
  
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers.entries()),
    data: responseData,
  };
}
