import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment, createTestRole } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq, isNull } from "drizzle-orm";

describe("Раздел 9: Роли (Roles)", () => {
  describe("9.1. Получение списка ролей", () => {
    it("9.1.1: Успешное получение списка", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      // Создаем системную роль
      const [systemRole] = await getTestDb()
        .insert(schema.roles)
        .values({
          organizationId: null,
          name: "System Role",
          permissionsConfig: {},
          isEditable: false,
        })
        .returning();

      // Создаем кастомную роль
      const customRole = await createTestRole({
        organizationId: organization.id,
        name: "Custom Role",
        permissionsConfig: {},
      });

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/roles",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      
      // Проверяем, что есть системные и кастомные роли
      const systemRoleInResponse = response.data.find((r: any) => r.id === systemRole.id);
      const customRoleInResponse = response.data.find((r: any) => r.id === customRole.id);
      
      expect(systemRoleInResponse).toBeDefined();
      expect(customRoleInResponse).toBeDefined();
      
      // Проверяем флаг isSystem
      expect(systemRoleInResponse).toHaveProperty("isSystem", true);
      expect(customRoleInResponse).toHaveProperty("isSystem", false);
    });

    it("9.1.2: Отображение системных и кастомных ролей", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      // Создаем системную роль
      await getTestDb()
        .insert(schema.roles)
        .values({
          organizationId: null,
          name: "System Role",
          permissionsConfig: {},
          isEditable: false,
        });

      // Создаем кастомную роль
      await createTestRole({
        organizationId: organization.id,
        name: "Custom Role",
        permissionsConfig: {},
      });

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/roles",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      
      // Проверяем, что системные роли имеют isSystem = true
      const systemRoles = response.data.filter((r: any) => r.isSystem === true);
      expect(systemRoles.length).toBeGreaterThan(0);
      
      // Проверяем, что кастомные роли имеют isSystem = false
      const customRoles = response.data.filter((r: any) => r.isSystem === false);
      expect(customRoles.length).toBeGreaterThan(0);
      
      // Проверяем структуру ответа
      response.data.forEach((role: any) => {
        expect(role).toHaveProperty("id");
        expect(role).toHaveProperty("name");
        expect(role).toHaveProperty("isSystem");
        expect(typeof role.isSystem).toBe("boolean");
      });
    });
  });
});
