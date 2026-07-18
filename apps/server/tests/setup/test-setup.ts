import { beforeAll, afterAll, beforeEach } from "vitest";
import { initTestDatabase, closeTestDatabase, cleanDatabase } from "../helpers/db";
import { setTestEnv } from "../helpers/env";

/**
 * Глобальная настройка тестов
 */
beforeAll(async () => {
  // Устанавливаем тестовое окружение
  setTestEnv();
  
  // Инициализируем тестовую базу данных
  await initTestDatabase();
});

beforeEach(async () => {
  // Очищаем базу данных перед каждым тестом
  await cleanDatabase();
});

afterAll(async () => {
  // Закрываем соединения после всех тестов
  await closeTestDatabase();
});
