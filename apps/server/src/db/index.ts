import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "@shared/schema";
import * as dotenv from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем переменные окружения только в development
// В production переменные должны быть установлены через Docker/систему
if (process.env.NODE_ENV !== "production") {
  dotenv.config({ path: resolve(__dirname, "../../.env") });
  dotenv.config({ path: resolve(__dirname, "../.env") });
}

/**
 * Конфигурация пула подключений для PostgreSQL
 * Оптимизирована для 5000 пользователей (не concurrent)
 * 
 * Рекомендации:
 * - min: минимальное количество соединений в пуле (для базовой нагрузки)
 * - max: максимальное количество соединений (для пиковых нагрузок)
 * - idleTimeoutMillis: время простоя соединения перед закрытием
 * - connectionTimeoutMillis: таймаут ожидания свободного соединения
 * - maxUses: максимальное количество использований соединения (предотвращает утечки)
 * - statement_timeout: таймаут выполнения SQL-запроса
 */
const getPoolConfig = (): PoolConfig => {
  const connectionString = process.env.DATABASE_URL;
  
  if (!connectionString) {
    throw new Error(
      "❌ DATABASE_URL не установлен в переменных окружения. " +
      "Убедитесь, что файл .env существует и содержит DATABASE_URL."
    );
  }

  return {
    connectionString,
    // Размер пула: оптимизирован для 5000 пользователей (не concurrent)
    // Предполагаем, что одновременно активны ~10-20% пользователей = 500-1000 запросов
    // При среднем времени выполнения запроса 50-100ms, нужно ~25-50 соединений
    min: 5,                    // Минимум соединений (для базовой нагрузки)
    max: 50,                   // Максимум соединений (для пиковых нагрузок)
    
    // Таймауты
    idleTimeoutMillis: 30000,  // 30 секунд - закрывать неиспользуемые соединения
    connectionTimeoutMillis: 10000, // 10 секунд - таймаут ожидания свободного соединения
    
    // Переиспользование соединений (предотвращает утечки памяти)
    maxUses: 7500,             // Переиспользовать соединение до 7500 раз
    
    // Настройки для production
    allowExitOnIdle: false,    // Не завершать процесс при отсутствии активных соединений
    
    // Дополнительные настройки для стабильности
    // statement_timeout устанавливается через SQL команду после подключения
    
    // Логирование (в development)
    ...(process.env.NODE_ENV === "development" && {
      log: (msg: string) => {
        if (msg.includes("error") || msg.includes("timeout")) {
          console.error(`[DB Pool] ${msg}`);
        }
      },
    }),
  };
};

/**
 * Singleton экземпляр пула подключений
 * Переиспользуется во всем приложении для эффективного управления соединениями
 */
let poolInstance: Pool | null = null;
let dbInstance: ReturnType<typeof drizzle> | null = null;

/**
 * Инициализация пула подключений и Drizzle ORM
 * Создает singleton экземпляры для переиспользования
 */
export function initDatabase() {
  if (poolInstance && dbInstance) {
    console.log("⚠️  База данных уже инициализирована. Используется существующий пул.");
    return { pool: poolInstance, db: dbInstance };
  }

  try {
    const config = getPoolConfig();
    poolInstance = new Pool(config);
    dbInstance = drizzle(poolInstance, { schema });

    // Обработка ошибок пула
    poolInstance.on("error", (err) => {
      console.error("❌ Неожиданная ошибка пула подключений:", err);
      // В production можно отправить в систему мониторинга (Sentry, DataDog и т.д.)
    });

    // Обработка подключения клиента
    poolInstance.on("connect", async (client) => {
      // Устанавливаем таймаут для каждого соединения (30 секунд на SQL-запрос)
      try {
        await client.query("SET statement_timeout = 30000");
      } catch (err) {
        console.warn("⚠️  Не удалось установить statement_timeout:", err);
      }
      
      client.on("error", (err) => {
        console.error("❌ Ошибка клиента БД:", err);
      });
    });

    console.log("✅ База данных инициализирована успешно");
    console.log(`📊 Конфигурация пула: min=${config.min}, max=${config.max}`);

    return { pool: poolInstance, db: dbInstance };
  } catch (error) {
    console.error("❌ Ошибка инициализации базы данных:", error);
    throw error;
  }
}

/**
 * Получить экземпляр Drizzle ORM
 * Автоматически инициализирует подключение при первом вызове
 */
export function getDb() {
  if (!dbInstance) {
    initDatabase();
  }
  if (!dbInstance) {
    throw new Error("❌ Не удалось инициализировать базу данных");
  }
  return dbInstance;
}

/**
 * Получить экземпляр пула подключений
 * Автоматически инициализирует подключение при первом вызове
 */
export function getPool() {
  if (!poolInstance) {
    initDatabase();
  }
  if (!poolInstance) {
    throw new Error("❌ Не удалось инициализировать пул подключений");
  }
  return poolInstance;
}

/**
 * Graceful shutdown: корректное закрытие всех соединений
 * Вызывается при завершении работы приложения (SIGTERM, SIGINT)
 */
export async function closeDatabase(): Promise<void> {
  if (poolInstance) {
    console.log("🔄 Закрытие пула подключений...");
    try {
      await poolInstance.end();
      poolInstance = null;
      dbInstance = null;
      console.log("✅ Пул подключений закрыт успешно");
    } catch (error) {
      console.error("❌ Ошибка при закрытии пула подключений:", error);
      throw error;
    }
  }
}

/**
 * Проверка подключения к базе данных
 * Полезно для health checks и мониторинга
 */
export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    const pool = getPool();
    const client = await pool.connect();
    try {
      await client.query("SELECT 1");
      return true;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("❌ Ошибка проверки подключения к БД:", error);
    return false;
  }
}

/**
 * Получить статистику пула подключений
 * Полезно для мониторинга и отладки
 */
export function getPoolStats() {
  if (!poolInstance) {
    return null;
  }

  return {
    totalCount: poolInstance.totalCount,
    idleCount: poolInstance.idleCount,
    waitingCount: poolInstance.waitingCount,
  };
}

// Автоматическая инициализация при импорте модуля (опционально)
// Раскомментируйте, если хотите автоматическую инициализацию:
// initDatabase();

// Экспорт для удобства
export { schema };
export type { Pool, PoolConfig };

