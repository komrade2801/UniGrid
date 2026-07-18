import { serve } from "@hono/node-server";
import { initDatabase, closeDatabase } from "./db/index.js";
import { createApp } from "./app";
import { env } from "./lib/env";
import { startScheduleMaintenance, startEventStatusUpdater } from "./lib/scheduler.js";

/**
 * Точка входа сервера
 */
async function main() {
  try {
    // Инициализация базы данных
    console.log("🔄 Инициализация базы данных...");
    initDatabase();

    // Создание Hono приложения
    console.log("🔄 Создание приложения...");
    const app = createApp();

    // Запуск планировщика для поддержания расписания (rolling window)
    console.log("🔄 Инициализация планировщика...");
    startScheduleMaintenance();
    
    // Запуск задачи для автоматического обновления статусов прошедших событий
    startEventStatusUpdater();

    // Запуск сервера
    const port = env.PORT;
    console.log(`🚀 Запуск сервера на порту ${port}...`);

    serve(
      {
        fetch: app.fetch,
        port,
      },
      (info) => {
        console.log(`✅ Сервер запущен на http://localhost:${info.port}`);
        console.log(`📊 Окружение: ${env.NODE_ENV}`);
      }
    );
  } catch (error) {
    console.error("❌ Ошибка запуска сервера:", error);
    process.exit(1);
  }
}

// Graceful shutdown
const shutdown = async (signal: string) => {
  console.log(`\n🛑 Получен сигнал ${signal}, завершение работы...`);
  try {
    await closeDatabase();
    console.log("✅ Сервер корректно завершен");
    process.exit(0);
  } catch (error) {
    console.error("❌ Ошибка при завершении работы:", error);
    process.exit(1);
  }
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Запуск приложения
main();

