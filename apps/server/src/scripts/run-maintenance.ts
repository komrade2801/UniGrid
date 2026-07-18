import { initDatabase, closeDatabase } from "../db/index.js";
import { runScheduleMaintenanceNow } from "../lib/scheduler.js";
import * as dotenv from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем переменные окружения только в development
// В production переменные должны быть установлены через Docker/систему
if (process.env.NODE_ENV !== "production") {
  // Ищем .env в корне проекта (от apps/server/src/scripts/ это ../../..)
  dotenv.config({ path: resolve(__dirname, "../../../.env") });
  // Ищем .env в apps/server/ (на случай, если там есть)
  dotenv.config({ path: resolve(__dirname, "../../.env") });
}

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL не установлен в переменных окружения");
  process.exit(1);
}

async function main() {
  try {
    console.log("🔄 Инициализация базы данных...");
    initDatabase();
    
    console.log("🚀 Запуск генерации событий (планировщик)...");
    const count = await runScheduleMaintenanceNow();
    
    console.log(`✅ Генерация завершена! Создано событий: ${count}`);
    
    // Закрываем соединения с БД
    await closeDatabase();
    
    process.exit(0);
  } catch (error) {
    console.error("❌ Ошибка при выполнении планировщика:", error);
    
    // Пытаемся закрыть соединения даже при ошибке
    try {
      await closeDatabase();
    } catch (closeError) {
      console.error("⚠️  Ошибка при закрытии соединений:", closeError);
    }
    
    process.exit(1);
  }
}

main();
