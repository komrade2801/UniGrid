import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment, createTestUser, addUserToOrganization } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 7: Посещаемость (Attendance)", () => {
  describe("7.1. Получение посещаемости события", () => {
    it("7.1.1: Успешное получение посещаемости", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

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

      const user = await createTestUser({
        login: "student",
        email: "student@test.com",
        password: "password123",
        fullName: "Student",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.attendance).values({
        eventId: event.id,
        studentId: member.id,
        status: "booked",
      });

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/attendance/events/${event.id}/attendance`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("event");
      expect(response.data).toHaveProperty("records");
      expect(Array.isArray(response.data.records)).toBe(true);
      expect(response.data.records.length).toBeGreaterThanOrEqual(1);
      expect(response.data.records[0]).toHaveProperty("studentId");
      expect(response.data.records[0]).toHaveProperty("status");
      expect(["booked", "present", "absent", "warned", "late"]).toContain(response.data.records[0].status);
      // Проверяем структуру события
      expect(response.data.event).toHaveProperty("id");
      expect(response.data.event).toHaveProperty("title");
      expect(response.data.event).toHaveProperty("startTime");
      expect(response.data.event).toHaveProperty("endTime");
    });

    it("7.1.2: Пустое событие", async () => {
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
          title: "Empty Event",
          startTime: new Date("2024-01-01T10:00:00Z"),
          endTime: new Date("2024-01-01T11:00:00Z"),
          status: "scheduled",
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/attendance/events/${event.id}/attendance`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("event");
      expect(response.data).toHaveProperty("records");
      expect(Array.isArray(response.data.records)).toBe(true);
      expect(response.data.records.length).toBe(0);
      // Проверяем структуру события
      expect(response.data.event).toHaveProperty("id");
      expect(response.data.event).toHaveProperty("title", "Empty Event");
    });
  });

  describe("7.2. Массовое сохранение посещаемости", () => {
    it("7.2.1: Сохранение посещаемости для всех участников", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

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

      const user1 = await createTestUser({
        login: "student1",
        email: "student1@test.com",
        password: "password123",
        fullName: "Student 1",
      });

      const user2 = await createTestUser({
        login: "student2",
        email: "student2@test.com",
        password: "password123",
        fullName: "Student 2",
      });

      const member1 = await addUserToOrganization({
        userId: user1.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const member2 = await addUserToOrganization({
        userId: user2.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.attendance).values({
        eventId: event.id,
        studentId: member1.id,
        status: "booked",
      });

      await db.insert(schema.attendance).values({
        eventId: event.id,
        studentId: member2.id,
        status: "booked",
      });

      const response = await testRequest(app, {
        method: "POST",
        path: `/api/attendance/events/${event.id}/attendance`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          records: [
            { studentId: member1.id, status: "present" },
            { studentId: member2.id, status: "absent" },
          ],
          notes: "Test notes",
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что статусы обновлены
      const [attendance1] = await db
        .select()
        .from(schema.attendance)
        .where(eq(schema.attendance.studentId, member1.id))
        .limit(1);

      expect(attendance1).toBeDefined();
      expect(attendance1.status).toBe("present");
    });
  });

  describe("7.3. Обновление одной записи посещаемости", () => {
    it("7.3.1: Обновление статуса", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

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

      const user = await createTestUser({
        login: "student",
        email: "student@test.com",
        password: "password123",
        fullName: "Student",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const [attendance] = await db
        .insert(schema.attendance)
        .values({
          eventId: event.id,
          studentId: member.id,
          status: "booked",
        })
        .returning();

      const response = await testRequest(app, {
        method: "PATCH",
        path: `/api/attendance/${attendance.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          status: "present",
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("success", true);
      expect(response.data).toHaveProperty("record");
      expect(response.data.record).toHaveProperty("status", "present");
      expect(response.data.record).toHaveProperty("id");
      expect(response.data.record).toHaveProperty("studentId");
    });
  });

  describe("7.4. История посещаемости", () => {
    it("7.4.1: Получение истории с фильтрацией", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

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
          startTime: new Date("2024-01-15T10:00:00Z"),
          endTime: new Date("2024-01-15T11:00:00Z"),
          status: "scheduled",
        })
        .returning();

      const user = await createTestUser({
        login: "student",
        email: "student@test.com",
        password: "password123",
        fullName: "Student",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.attendance).values({
        eventId: event.id,
        studentId: member.id,
        status: "present",
      });

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/attendance/history?studentId=${member.id}&startDate=2024-01-01&endDate=2024-01-31`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("records");
      expect(response.data).toHaveProperty("pagination");
      expect(Array.isArray(response.data.records)).toBe(true);
      expect(response.data.records.length).toBeGreaterThanOrEqual(1);
      // Проверяем структуру записи истории
      expect(response.data.records[0]).toHaveProperty("id");
      expect(response.data.records[0]).toHaveProperty("eventId");
      expect(response.data.records[0]).toHaveProperty("studentId");
      expect(response.data.records[0]).toHaveProperty("status");
      expect(response.data.records[0]).toHaveProperty("event");
      expect(response.data.records[0]).toHaveProperty("student");
      // Проверяем пагинацию
      expect(response.data.pagination).toHaveProperty("total");
      expect(response.data.pagination).toHaveProperty("limit");
      expect(response.data.pagination).toHaveProperty("offset");
    });

    it("7.4.2: Фильтрация по статусу", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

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

      const user = await createTestUser({
        login: "student",
        email: "student@test.com",
        password: "password123",
        fullName: "Student",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.attendance).values({
        eventId: event.id,
        studentId: member.id,
        status: "absent",
      });

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/attendance/history?status=absent`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("records");
      expect(response.data).toHaveProperty("pagination");
      expect(Array.isArray(response.data.records)).toBe(true);
      expect(response.data.records.length).toBeGreaterThanOrEqual(1);
      // Проверяем структуру записи истории
      expect(response.data.records[0]).toHaveProperty("id");
      expect(response.data.records[0]).toHaveProperty("eventId");
      expect(response.data.records[0]).toHaveProperty("studentId");
      expect(response.data.records[0]).toHaveProperty("status");
      expect(response.data.records[0]).toHaveProperty("event");
      expect(response.data.records[0]).toHaveProperty("student");
      // Проверяем пагинацию
      expect(response.data.pagination).toHaveProperty("total");
      expect(response.data.pagination).toHaveProperty("limit");
      expect(response.data.pagination).toHaveProperty("offset");
    });
  });
});
