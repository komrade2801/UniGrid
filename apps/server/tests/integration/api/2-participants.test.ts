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

describe("Раздел 2: Участники организации (Participants)", () => {
  describe("2.1. Получение списка участников", () => {
    it("2.1.1: Успешное получение списка", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      // Создаем дополнительных участников
      const user2 = await createTestUser({
        login: "user2",
        email: "user2@test.com",
        password: "password123",
        fullName: "User 2",
      });

      const role = await createTestRole({
        organizationId: organization.id,
        name: "Member",
        permissionsConfig: {},
      });

      await addUserToOrganization({
        userId: user2.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/participants",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      expect(response.data.length).toBeGreaterThanOrEqual(2);
      
      const participant = response.data.find((p: any) => p.login === "user2");
      expect(participant).toBeDefined();
      expect(participant).toHaveProperty("id");
      expect(participant).toHaveProperty("fullName");
      expect(participant).toHaveProperty("email");
      expect(participant).toHaveProperty("role");
      expect(participant).toHaveProperty("isActive");
    });
  });

  describe("2.2. Получение одного участника", () => {
    it("2.2.1: Успешное получение", async () => {
      const app = createTestApp();
      const { token, organization, member } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("id", member.id);
      expect(response.data).toHaveProperty("fullName");
      expect(response.data).toHaveProperty("email");
    });

    it("2.2.2: Несуществующий участник", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/participants/00000000-0000-0000-0000-000000000000",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(404);
    });
  });

  describe("2.3. Создание участника", () => {
    it("2.3.1: Создание нового пользователя", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/participants",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          login: "newuser",
          email: "newuser@test.com",
          password: "password123",
          fullName: "New User",
          roleId: role.id,
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("email", "newuser@test.com");
      expect(response.data).toHaveProperty("fullName", "New User");

      // Проверяем, что пользователь создан в БД
      const db = getTestDb();
      const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, "newuser@test.com"))
        .limit(1);

      expect(user).toBeDefined();
      expect(user.email).toBe("newuser@test.com");
    });

    it("2.3.2: Добавление существующего пользователя в организацию", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      // Создаем пользователя вне организации
      const existingUser = await createTestUser({
        login: "existing",
        email: "existing@test.com",
        password: "password123",
        fullName: "Existing User",
      });

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/participants",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          login: "existing",
          email: "existing@test.com",
          password: "password123", // Пароль игнорируется для существующего пользователя
          fullName: "Existing User",
          roleId: role.id,
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data.email).toBe("existing@test.com");

      // Проверяем, что пользователь добавлен в организацию
      const db = getTestDb();
      const [member] = await db
        .select()
        .from(schema.organizationMembers)
        .where(eq(schema.organizationMembers.userId, existingUser.id))
        .limit(1);

      expect(member).toBeDefined();
      expect(member.organizationId).toBe(organization.id);
    });

    it("2.3.3: Дублирование email в организации", async () => {
      const app = createTestApp();
      const { token, organization, role, user } = await createTestEnvironment();

      // Пытаемся создать участника с тем же email
      const response = await testRequest(app, {
        method: "POST",
        path: "/api/participants",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          login: user.login,
          email: user.email || `${user.login}@test.com`,
          password: "password123",
          fullName: "Duplicate User",
          roleId: role.id,
        },
      });

      expect(response.status).toBe(400);
    });

    it("2.3.4: Валидация пароля - менее 8 символов", async () => {
      const app = createTestApp();
      const { token, role } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/participants",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          login: "shortpass",
          email: "shortpass@test.com",
          password: "short",
          fullName: "Short Password User",
          roleId: role.id,
        },
      });

      expect(response.status).toBe(400);
    });

    it("2.3.5: Валидация обязательных полей", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/participants",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {},
      });

      expect(response.status).toBe(400);
    });
  });

  describe("2.4. Обновление участника", () => {
    it("2.4.1: Обновление основных данных", async () => {
      const app = createTestApp();
      const { token, member } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          fullName: "Updated Name",
          email: "updated@test.com",
          phone: "+1234567890",
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("fullName", "Updated Name");
      expect(response.data).toHaveProperty("email", "updated@test.com");
      expect(response.data).toHaveProperty("phone", "+1234567890");
    });

    it("2.4.2: Обновление пароля", async () => {
      const app = createTestApp();
      const { token, member, user } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          password: "newpassword123",
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что новый пароль работает
      const loginResponse = await testRequest(app, {
        method: "POST",
        path: "/api/auth/login",
        body: {
          login: user.login,
          password: "newpassword123",
        },
      });

      expect(loginResponse.status).toBe(200);
    });

    it("2.4.3: Обновление profileData (слияние)", async () => {
      const app = createTestApp();
      const { token, member } = await createTestEnvironment();

      // Сначала устанавливаем начальные данные
      const db = getTestDb();
      await db
        .update(schema.users)
        .set({
          profileData: {
            bio: "Initial bio",
            telegram: "initial_telegram",
          },
        })
        .where(eq(schema.users.id, member.userId));

      // Обновляем только telegram
      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          profileData: {
            telegram: "updated_telegram",
          },
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что bio сохранился, а telegram обновился
      const [updatedUser] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, member.userId))
        .limit(1);

      expect(updatedUser.profileData).toHaveProperty("bio", "Initial bio");
      expect(updatedUser.profileData).toHaveProperty("telegram", "updated_telegram");
    });

    it("2.4.4: Обновление internalProfileData (слияние)", async () => {
      const app = createTestApp();
      const { token, member } = await createTestEnvironment();

      // Устанавливаем начальные данные
      const db = getTestDb();
      await db
        .update(schema.organizationMembers)
        .set({
          internalProfileData: {
            notes: "Initial notes",
          },
        })
        .where(eq(schema.organizationMembers.id, member.id));

      // Обновляем только notes
      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          internalProfileData: {
            notes: "Updated notes",
          },
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что данные обновились
      const [updatedMember] = await db
        .select()
        .from(schema.organizationMembers)
        .where(eq(schema.organizationMembers.id, member.id))
        .limit(1);

      expect(updatedMember.internalProfileData).toHaveProperty("notes", "Updated notes");
    });

    it("2.4.5: Изменение роли", async () => {
      const app = createTestApp();
      const { token, member, organization } = await createTestEnvironment();

      const newRole = await createTestRole({
        organizationId: organization.id,
        name: "New Role",
        permissionsConfig: {},
      });

      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          roleId: newRole.id,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("roleId", newRole.id);
    });

    it("2.4.6: Деактивация участника", async () => {
      const app = createTestApp();
      const { token, member } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/participants/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          isActive: false,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("isActive", false);
    });
  });

  describe("2.5. Удаление участника", () => {
    it("2.5.1: Удаление из организации", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      // Создаем участника для удаления
      const userToDelete = await createTestUser({
        login: "todelete",
        email: "todelete@test.com",
        password: "password123",
        fullName: "To Delete",
      });

      const memberToDelete = await addUserToOrganization({
        userId: userToDelete.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/participants/${memberToDelete.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("success", true);
      expect(response.data).toHaveProperty("message");

      // Проверяем, что участник удален из организации
      const db = getTestDb();
      const [deletedMember] = await db
        .select()
        .from(schema.organizationMembers)
        .where(eq(schema.organizationMembers.id, memberToDelete.id))
        .limit(1);

      expect(deletedMember).toBeUndefined();

      // Проверяем, что пользователь остался в БД
      const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, userToDelete.id))
        .limit(1);

      expect(user).toBeDefined();
    });
  });
});
