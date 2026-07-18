#!/usr/bin/env node

/**
 * Скрипт для применения миграций к тестовой БД
 * Устанавливает TEST_DATABASE_URL как DATABASE_URL
 */

import { spawn } from "child_process";
import * as dotenv from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем .env файлы
dotenv.config({ path: resolve(__dirname, "../../.env") });
dotenv.config({ path: resolve(__dirname, "../.env") });

// Получаем TEST_DATABASE_URL или используем дефолтное значение
const testDbUrl = process.env.TEST_DATABASE_URL || 
  "postgresql://postgres:postgres@localhost:5434/unigrid_test";

// Устанавливаем DATABASE_URL для миграций
process.env.DATABASE_URL = testDbUrl;

console.log(`🔄 Применение миграций к тестовой БД...`);
console.log(`🔗 Database: ${testDbUrl.replace(/:[^:@]+@/, ":***@")}`);

// Запускаем миграции
const migrateProcess = spawn("tsx", ["src/db/migrate.ts"], {
  cwd: resolve(__dirname, ".."),
  stdio: "inherit",
  env: {
    ...process.env,
    DATABASE_URL: testDbUrl,
  },
  shell: true,
});

migrateProcess.on("close", (code) => {
  process.exit(code || 0);
});

migrateProcess.on("error", (error) => {
  console.error("❌ Ошибка запуска миграций:", error);
  process.exit(1);
});
