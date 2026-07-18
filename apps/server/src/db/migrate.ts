import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import * as dotenv from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем переменные окружения только в development
// В production переменные должны быть установлены через Docker/систему
if (process.env.NODE_ENV !== "production") {
  // Ищем .env в корне проекта (от apps/server/src/db/ это ../../../)
  dotenv.config({ path: resolve(__dirname, "../../../.env") });
  // Ищем .env в apps/server/ (на случай, если там есть)
  dotenv.config({ path: resolve(__dirname, "../../.env") });
  // Ищем .env в apps/server/src/ (на случай, если там есть)
  dotenv.config({ path: resolve(__dirname, "../.env") });
}

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL is not set in .env file");
  process.exit(1);
}

async function main() {
  console.log("🔄 Running migrations...");
  console.log(`🔗 Database: ${DATABASE_URL!.replace(/:[^:@]+@/, ":***@")}`);

  const pool = new pg.Pool({ connectionString: DATABASE_URL! });
  const db = drizzle(pool);

  try {
    await migrate(db, {
      migrationsFolder: resolve(__dirname, "../../drizzle"),
    });
    console.log("✅ Migrations completed successfully!");
  } catch (error) {
    console.error("❌ Migration failed:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
