import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./tests/setup/test-setup.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    teardownTimeout: 10000,
    pool: "forks",
    poolOptions: {
      forks: {
        singleFork: true, // Используем один процесс для избежания конфликтов БД
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
      // Правильный путь к shared пакету
      "@shared": resolve(__dirname, "../../packages/shared"),
      // Для импорта @shared/schema - используем исходный TypeScript файл для тестов
      "@shared/schema": resolve(__dirname, "../../packages/shared/schema.ts"),
    },
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".mjs"],
  },
});
