import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment, createTestUser, addUserToOrganization } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 6: События (Events)", () => {
  describe("6.1. Получение списка событий", () => {
    it("6.1.1: Успешное получение списка", async () => {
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

      const [event] = await db
        .insert(schema.events)
        .values({
          organizationId: organization.id,
          locationId: location.id,
          title: "Test Event",
          startTime: new Date("2024-01-01T10:00:00Z"),
          endTime: new Date("2024-01-01T11:00:00Z"),
          status: "scheduled",
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/events",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      
      const e = response.data.find((ev: any) => ev.id === event.id);
      expect(e).toBeDefined();
      expect(e).toHaveProperty("id");
      expect(e).toHaveProperty("title", "Test Event");
    });

    it("6.1.2: Фильтрация по дате (start, end)", async () => {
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

      await db.insert(schema.events).values({
        organizationId: organization.id,
        locationId: location.id,
        title: "Event in Range",
        startTime: new Date("2024-01-15T10:00:00Z"),
        endTime: new Date("2024-01-15T11:00:00Z"),
        status: "scheduled",
      });

      await db.insert(schema.events).values({
        organizationId: organization.id,
        locationId: location.id,
        title: "Event Out of Range",
        startTime: new Date("2024-02-15T10:00:00Z"),
        endTime: new Date("2024-02-15T11:00:00Z"),
        status: "scheduled",
      });

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/events?start=2024-01-01&end=2024-01-31",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      // Проверяем, что события отфильтрованы по дате
      const inRange = response.data.find((e: any) => e.title === "Event in Range");
      const outOfRange = response.data.find((e: any) => e.title === "Event Out of Range");
      expect(inRange).toBeDefined();
      expect(outOfRange).toBeUndefined();
    });
  });

  describe("6.2. Получение одного события", () => {
    it("6.2.1: Успешное получение", async () => {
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

      const [event] = await db
        .insert(schema.events)
        .values({
          organizationId: organization.id,
          locationId: location.id,
          title: "Test Event",
          startTime: new Date("2024-01-01T10:00:00Z"),
          endTime: new Date("2024-01-01T11:00:00Z"),
          status: "scheduled",
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/events/${event.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("id", event.id);
      expect(response.data).toHaveProperty("title", "Test Event");
    });
  });

  describe("6.3. Создание события", () => {
    it("6.3.1: Создание разового события", async () => {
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
        path: "/api/events",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          title: "New Event",
          locationId: location.id,
          startTime: "2024-01-01T10:00:00Z",
          endTime: "2024-01-01T11:00:00Z",
          materials: {
            color: "#FF5733",
          },
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("title", "New Event");
      expect(response.data).toHaveProperty("activityId", null);
      expect(response.data).toHaveProperty("materials");
      expect(response.data.materials).toHaveProperty("color", "#FF5733");
    });

    it("6.3.2: Создание события из секции", async () => {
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
          materials: {
            color: "#33FF57",
          },
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/events",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          title: "Activity Event",
          locationId: location.id,
          activityId: activity.id,
          startTime: "2024-01-01T10:00:00Z",
          endTime: "2024-01-01T11:00:00Z",
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("activityId", activity.id);
    });

    it("6.3.7: Валидация времени (endTime > startTime)", async () => {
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
        path: "/api/events",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          title: "Invalid Time Event",
          locationId: location.id,
          startTime: "2024-01-01T11:00:00Z",
          endTime: "2024-01-01T10:00:00Z", // Ранее startTime
        },
      });

      expect(response.status).toBe(400);
    });

    it("6.3.8: Валидация обязательных полей", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/events",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {},
      });

      expect(response.status).toBe(400);
    });
  });

  describe("6.4. Обновление события", () => {
    it("6.4.1: Обновление основных данных", async () => {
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

      const [event] = await db
        .insert(schema.events)
        .values({
          organizationId: organization.id,
          locationId: location.id,
          title: "Original Title",
          startTime: new Date("2024-01-01T10:00:00Z"),
          endTime: new Date("2024-01-01T11:00:00Z"),
          status: "scheduled",
        })
        .returning();

      const response = await testRequest(app, {
        method: "PATCH",
        path: `/api/events/${event.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          title: "Updated Title",
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("title", "Updated Title");
    });
  });

  describe("6.5. Удаление события", () => {
    it("6.5.1: Удаление события", async () => {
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

      const [event] = await db
        .insert(schema.events)
        .values({
          organizationId: organization.id,
          locationId: location.id,
          title: "To Delete",
          startTime: new Date("2024-01-01T10:00:00Z"),
          endTime: new Date("2024-01-01T11:00:00Z"),
          status: "scheduled",
        })
        .returning();

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/events/${event.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что событие удалено
      const [deletedEvent] = await db
        .select()
        .from(schema.events)
        .where(eq(schema.events.id, event.id))
        .limit(1);

      expect(deletedEvent).toBeUndefined();
    });
  });
});
