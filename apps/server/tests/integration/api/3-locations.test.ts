import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 3: Локации (Locations)", () => {
  describe("3.1. Получение списка локаций", () => {
    it("3.1.1: Успешное получение списка", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      // Создаем локацию через БД
      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: { address: "Test Address" },
          isArchived: false,
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/locations",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      expect(response.data.length).toBeGreaterThanOrEqual(1);
      
      const loc = response.data.find((l: any) => l.id === location.id);
      expect(loc).toBeDefined();
      expect(loc).toHaveProperty("id");
      expect(loc).toHaveProperty("name", "Test Location");
      expect(loc).toHaveProperty("metadata");
      expect(loc).toHaveProperty("isArchived", false);
    });
  });

  describe("3.2. Получение одной локации", () => {
    it("3.2.1: Успешное получение", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: { address: "Test Address" },
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/locations/${location.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("id", location.id);
      expect(response.data).toHaveProperty("name", "Test Location");
    });
  });

  describe("3.3. Создание локации", () => {
    it("3.3.1: Создание новой локации", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/locations",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "New Location",
          metadata: {
            address: "123 Main St",
            capacity: 50,
          },
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("name", "New Location");
      expect(response.data).toHaveProperty("metadata");
      expect(response.data.metadata).toHaveProperty("address", "123 Main St");
    });

    it("3.3.2: Валидация обязательных полей", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/locations",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "",
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe("3.4. Обновление локации", () => {
    it("3.4.1: Обновление данных", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Original Name",
          metadata: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "PUT",
        path: `/api/locations/${location.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "Updated Name",
          metadata: {
            address: "Updated Address",
          },
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("name", "Updated Name");
      expect(response.data).toHaveProperty("metadata");
      expect(response.data.metadata).toHaveProperty("address", "Updated Address");
    });
  });

  describe("3.5. Удаление локации", () => {
    it("3.5.1: Удаление без зависимостей", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "To Delete",
          metadata: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/locations/${location.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что локация удалена
      const [deletedLocation] = await db
        .select()
        .from(schema.locations)
        .where(eq(schema.locations.id, location.id))
        .limit(1);

      expect(deletedLocation).toBeUndefined();
    });
  });

  describe("3.6. Архивация локации", () => {
    it("3.6.1: Успешная архивация", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "To Archive",
          metadata: {},
          isArchived: false,
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: `/api/locations/${location.id}/archive`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("isArchived", true);
      expect(response.data).toHaveProperty("archivedAt");
      expect(response.data.archivedAt).not.toBeNull();
    });
  });
});
