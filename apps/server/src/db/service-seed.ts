import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as dotenv from "dotenv";
import * as schema from "@shared/schema";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { eq, inArray } from "drizzle-orm";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

if (process.env.NODE_ENV !== "production") {
  dotenv.config({ path: resolve(__dirname, "../../.env") });
  dotenv.config({ path: resolve(__dirname, "../.env") });
}

if (!process.env.DATABASE_URL) {
  throw new Error("❌ DATABASE_URL не найден в .env");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });

const ROLES_TO_MAKE_EDITABLE = ["Parent", "Student"] as const;

/**
 * Устанавливает isEditable = true только для ролей Parent и Student.
 * Запуск: npm run db:seed:service  (или tsx src/db/service-seed.ts)
 */
async function serviceSeed() {
  try {
    const rolesList = await db
      .select({
        id: schema.roles.id,
        name: schema.roles.name,
        isEditable: schema.roles.isEditable,
      })
      .from(schema.roles)
      .where(inArray(schema.roles.name, [...ROLES_TO_MAKE_EDITABLE]));

    if (rolesList.length === 0) {
      console.log("Роли Parent и/или Student не найдены в БД.");
      return;
    }

    console.log("Установка isEditable = true для ролей Parent и Student:");
    for (const role of rolesList) {
      await db
        .update(schema.roles)
        .set({ isEditable: true })
        .where(eq(schema.roles.id, role.id));
      console.log(`  ${role.name}: isEditable ${role.isEditable} → true`);
    }
    console.log("✅ Готово.");
  } catch (error) {
    console.error("❌ Ошибка service-seed:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

serviceSeed();
