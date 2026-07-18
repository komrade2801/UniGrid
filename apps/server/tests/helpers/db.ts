import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { sql } from "drizzle-orm";
import { initDatabase, getDb, getPool, closeDatabase, schema } from "../../src/db/index";

let testInitialized = false;

/**
 * Инициализация тестовой базы данных
 */
export async function initTestDatabase() {
  if (testInitialized) {
    return { pool: getPool(), db: getDb() };
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL не установлен для тестов");
  }

  // Инициализируем через существующую функцию
  const result = initDatabase();
  testInitialized = true;

  return result;
}

/**
 * Получение экземпляра тестовой БД
 */
export function getTestDb() {
  if (!testInitialized) {
    initDatabase();
    testInitialized = true;
  }
  return getDb();
}

/**
 * Очистка всех таблиц в тестовой БД
 * Использует безопасный подход - очищает только существующие таблицы
 */
export async function cleanDatabase() {
  const db = getTestDb();
  
  // Список таблиц в правильном порядке (с учетом foreign keys)
  // event_staff - это поле в таблице events (jsonb), а не отдельная таблица
  const tables = [
    "attendance",
    "payments",
    "transactions",
    "student_subscriptions",
    "salary_settings",
    "events",
    "activity_assignments",
    "activities",
    "participant_group_members",
    "participant_groups",
    "member_locations",
    "locations",
    "notification_deliveries",
    "notification_campaigns",
    "telegram_links",
    "telegram_link_tokens",
    "in_app_notifications",
    "organization_members",
    "roles",
    "organizations",
    "user_relationships",
    "users",
  ];
  
  // Очищаем таблицы по одной, игнорируя ошибки для несуществующих
  for (const table of tables) {
    try {
      await db.execute(sql.raw(`TRUNCATE TABLE "${table}" CASCADE`));
    } catch (error: any) {
      // Игнорируем ошибки о несуществующих таблицах
      if (error?.code !== "42P01") {
        // 42P01 = relation does not exist
        throw error;
      }
    }
  }
  
  // Сбрасываем последовательности (если они существуют)
  try {
    await db.execute(sql`SELECT setval(pg_get_serial_sequence('users', 'id'), 1, false)`);
  } catch {
    // Игнорируем ошибки
  }
  try {
    await db.execute(sql`SELECT setval(pg_get_serial_sequence('organizations', 'id'), 1, false)`);
  } catch {
    // Игнорируем ошибки
  }
}

/**
 * Закрытие соединений с тестовой БД
 */
export async function closeTestDatabase() {
  try {
    await closeDatabase();
  } catch (error) {
    // Игнорируем ошибки при закрытии, если пул уже закрыт
    console.warn("Предупреждение при закрытии пула БД:", error);
  }
}
