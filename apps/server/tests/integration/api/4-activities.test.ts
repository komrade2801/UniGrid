import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 4: Активности (Activities)", () => {
  describe("4.1. Получение списка активностей", () => {
    it("4.1.1: Успешное получение списка", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      // Создаем локацию и активность
      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const [activity] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "Test Activity",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
          isArchived: false,
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/activities",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      
      const act = response.data.find((a: any) => a.id === activity.id);
      expect(act).toBeDefined();
      expect(act).toHaveProperty("id");
      expect(act).toHaveProperty("name", "Test Activity");
      expect(act).toHaveProperty("defaultLocationId", location.id);
    });
  });

  describe("4.2. Получение одной активности", () => {
    it("4.2.1: Успешное получение", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const [activity] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "Test Activity",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/activities/${activity.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("id", activity.id);
      expect(response.data).toHaveProperty("name", "Test Activity");
    });
  });

  describe("4.3. Создание активности", () => {
    it("4.3.1: Создание с минимальными данными", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/activities",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "New Activity",
          defaultLocationId: location.id,
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("name", "New Activity");
      expect(response.data).toHaveProperty("defaultLocationId", location.id);
      expect(response.data).toHaveProperty("scheduleConfig");
      expect(response.data).toHaveProperty("materials");
    });

    it("4.3.2: Создание с RRULE расписанием", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/activities",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "RRULE Activity",
          defaultLocationId: location.id,
          scheduleConfig: {
            rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
            startTime: "10:00",
            durationMinutes: 60,
            activeRange: {
              from: "2024-01-01",
              to: "2024-12-31",
            },
          },
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("scheduleConfig");
      expect(response.data.scheduleConfig).toHaveProperty("rrule", "FREQ=WEEKLY;BYDAY=MO,WE,FR");
    });

    it("4.3.3: Создание с материалами (цвет, описание)", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/activities",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "Colored Activity",
          defaultLocationId: location.id,
          materials: {
            color: "#FF5733",
            description: "Test description",
            dropInPrice: 500,
          },
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("materials");
      expect(response.data.materials).toHaveProperty("color", "#FF5733");
      expect(response.data.materials).toHaveProperty("description", "Test description");
      expect(response.data.materials).toHaveProperty("dropInPrice", 500);
    });

    it("4.3.4: Валидация обязательных полей", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/activities",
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

  describe("4.4. Обновление активности", () => {
    it("4.4.1: Обновление основных данных", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const [activity] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "Original Name",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "PATCH",
        path: `/api/activities/${activity.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "Updated Name",
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("name", "Updated Name");
    });
  });

  describe("4.5. Удаление активности", () => {
    it("4.5.1: Удаление без зависимостей", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const [activity] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "To Delete",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
        })
        .returning();

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/activities/${activity.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что активность удалена
      const [deletedActivity] = await db
        .select()
        .from(schema.activities)
        .where(eq(schema.activities.id, activity.id))
        .limit(1);

      expect(deletedActivity).toBeUndefined();
    });
  });

  describe("4.6. Архивация активности", () => {
    it("4.6.1: Успешная архивация", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [location] = await db
        .insert(schema.locations)
        .values({
          organizationId: organization.id,
          name: "Test Location",
          metadata: {},
        })
        .returning();

      const [activity] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "To Archive",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
          isArchived: false,
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: `/api/activities/${activity.id}/archive`,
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
