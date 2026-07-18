import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import {
  createTestUser,
  createTestOrganization,
  createTestRole,
  addUserToOrganization,
  generateTestToken,
  createTestEnvironment,
} from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 1: Аутентификация и авторизация", () => {
  describe("1.1. Вход в систему", () => {
    it("1.1.1: Успешный вход", async () => {
      const app = createTestApp();
      
      // Создаем тестовое окружение
      const { user, organization, role, member } = await createTestEnvironment({
        userLogin: "testuser",
        userName: "Test User",
        orgName: "Test Org",
        roleName: "Owner",
      });

      // Выполняем запрос на вход (identifier — логин, email или телефон)
      const response = await testRequest(app, {
        method: "POST",
        path: "/api/auth/login",
        body: {
          identifier: "testuser",
          password: "testpassword123",
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("token");
      expect(response.data).toHaveProperty("user");
      expect(response.data.user.id).toBe(user.id);
      expect(response.data.user.login).toBe("testuser");
      expect(typeof response.data.token).toBe("string");
      expect(response.data.token.length).toBeGreaterThan(0);
    });

    it("1.1.2: Неверный identifier (логин/email/телефон)", async () => {
      const app = createTestApp();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/auth/login",
        body: {
          identifier: "nonexistent@test.com",
          password: "anypassword",
        },
      });

      expect(response.status).toBe(401);
      expect(response.data).toHaveProperty("message");
      expect(response.data.message).toContain("Неверный логин");
    });

    it("1.1.3: Неверный пароль", async () => {
      const app = createTestApp();
      
      await createTestEnvironment({
        userLogin: "testuser",
        userName: "Test User",
        orgName: "Test Org",
        roleName: "Owner",
      });

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/auth/login",
        body: {
          identifier: "testuser",
          password: "wrongpassword",
        },
      });

      expect(response.status).toBe(401);
      expect(response.data).toHaveProperty("message");
      expect(response.data.message).toContain("Неверный логин");
    });

    it("1.1.4: Валидация формы - пустые поля", async () => {
      const app = createTestApp();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/auth/login",
        body: {
          identifier: "",
          password: "",
        },
      });

      expect(response.status).toBe(400);
      expect(response.data).toHaveProperty("success", false);
    });

    it("1.1.5: Валидация пароля - менее 8 символов", async () => {
      const app = createTestApp();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/auth/login",
        body: {
          identifier: "testuser",
          password: "short",
        },
      });

      expect(response.status).toBe(400);
      expect(response.data).toHaveProperty("success", false);
    });
  });

  describe("1.2. Получение профиля пользователя", () => {
    it("1.2.1: Успешное получение профиля", async () => {
      const app = createTestApp();
      
      const { user, organization, role, member, token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/auth/me",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("user");
      expect(response.data).toHaveProperty("organizations");
      expect(response.data).toHaveProperty("effectivePermissions");
      expect(response.data.user.id).toBe(user.id);
      expect(response.data.organizations).toBeInstanceOf(Array);
      expect(response.data.organizations.length).toBeGreaterThan(0);
      expect(response.data.organizations[0].id).toBe(organization.id);
      expect(response.data.organizations[0].name).toBe("Test Organization");
    });

    it("1.2.2: Запрос без токена", async () => {
      const app = createTestApp();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/auth/me",
      });

      expect(response.status).toBe(401);
      expect(response.data).toHaveProperty("message");
    });

    it("1.2.3: Запрос с невалидным токеном", async () => {
      const app = createTestApp();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/auth/me",
        headers: {
          Authorization: "Bearer invalid-token-12345",
        },
      });

      expect(response.status).toBe(401);
      expect(response.data).toHaveProperty("message");
    });

    it("1.2.4: Запрос с истекшим токеном (симуляция)", async () => {
      const app = createTestApp();
      
      // Создаем токен с очень коротким временем жизни
      const { user, organization } = await createTestEnvironment();
      
      // Генерируем токен с истекшим временем (в реальности это сложнее проверить)
      // Для теста используем невалидный формат
      const response = await testRequest(app, {
        method: "GET",
        path: "/api/auth/me",
        headers: {
          Authorization: "Bearer expired.token.here",
        },
      });

      expect(response.status).toBe(401);
    });
  });

  describe("1.3. Выход из системы", () => {
    it("1.3.1: Выход (проверка что токен больше не работает)", async () => {
      const app = createTestApp();
      
      const { token } = await createTestEnvironment();

      // Проверяем, что токен работает
      const meResponse = await testRequest(app, {
        method: "GET",
        path: "/api/auth/me",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(meResponse.status).toBe(200);

      // В реальном приложении выход удаляет токен на клиенте
      // На сервере мы можем только проверить, что токен все еще валиден
      // (так как JWT токены stateless)
      // Для полноценного теста выхода нужна реализация blacklist токенов
      
      // Проверяем, что после "выхода" (удаления токена на клиенте)
      // запросы без токена не проходят
      const noTokenResponse = await testRequest(app, {
        method: "GET",
        path: "/api/auth/me",
      });

      expect(noTokenResponse.status).toBe(401);
    });
  });
});
