/**
 * Установка переменных окружения для тестов
 */
export function setTestEnv() {
  // Устанавливаем NODE_ENV=test
  process.env.NODE_ENV = "test";
  
  // Устанавливаем тестовую базу данных (если не задана)
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/unigrid_test";
  }
  
  // Устанавливаем JWT_SECRET для тестов (минимум 32 символа)
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = "test-jwt-secret-key-minimum-32-characters-long";
  }
  
  // Устанавливаем PORT для тестов
  if (!process.env.PORT) {
    process.env.PORT = "3001";
  }
}
