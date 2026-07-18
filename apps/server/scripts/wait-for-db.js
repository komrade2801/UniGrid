#!/usr/bin/env node

/**
 * Скрипт для ожидания готовности базы данных
 * Используется перед применением миграций
 */

import { Pool } from "pg";
import * as dotenv from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем .env файлы
dotenv.config({ path: resolve(__dirname, "../../.env") });
dotenv.config({ path: resolve(__dirname, "../.env") });

const connectionString = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;

if (!connectionString) {
  console.error("❌ DATABASE_URL или TEST_DATABASE_URL не установлен");
  process.exit(1);
}

const pool = new Pool({ connectionString });

async function waitForDatabase(maxAttempts = 30, delayMs = 1000) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const client = await pool.connect();
      await client.query("SELECT 1");
      client.release();
      console.log("✅ База данных готова");
      await pool.end();
      process.exit(0);
    } catch (error) {
      console.log(`⏳ Попытка ${i + 1}/${maxAttempts}: ожидание подключения к БД...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  
  console.error("❌ Не удалось подключиться к базе данных");
  await pool.end();
  process.exit(1);
}

waitForDatabase();
