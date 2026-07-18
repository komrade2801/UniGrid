import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment, createTestUser, addUserToOrganization } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 8: Назначения (Assignments)", () => {
  describe("8.1. Получение списка назначений", () => {
    it("8.1.1: Успешное получение списка", async () => {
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

      const user = await createTestUser({
        login: "member",
        email: "member@test.com",
        password: "password123",
        fullName: "Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const [assignment] = await db
        .insert(schema.activityAssignments)
        .values({
          activityId: activity.id,
          memberId: member.id,
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/assignments",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      
      const a = response.data.find((ass: any) => ass.id === assignment.id);
      expect(a).toBeDefined();
      expect(a).toHaveProperty("id");
      expect(a).toHaveProperty("activityId", activity.id);
    });

    it("8.1.2: Фильтрация по активности", async () => {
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

      const [activity1] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "Activity 1",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
        })
        .returning();

      const [activity2] = await db
        .insert(schema.activities)
        .values({
          organizationId: organization.id,
          name: "Activity 2",
          defaultLocationId: location.id,
          scheduleConfig: {},
          materials: {},
        })
        .returning();

      const user = await createTestUser({
        login: "member",
        email: "member@test.com",
        password: "password123",
        fullName: "Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.activityAssignments).values({
        activityId: activity1.id,
        memberId: member.id,
      });

      await db.insert(schema.activityAssignments).values({
        activityId: activity2.id,
        memberId: member.id,
      });

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/assignments?activityId=${activity1.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      expect(response.data.every((a: any) => a.activityId === activity1.id)).toBe(true);
    });
  });

  describe("8.2. Создание назначения", () => {
    it("8.2.1: Назначение участника на активность", async () => {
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

      const user = await createTestUser({
        login: "member",
        email: "member@test.com",
        password: "password123",
        fullName: "Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/assignments",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          activityId: activity.id,
          memberId: member.id,
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("activityId", activity.id);
      expect(response.data).toHaveProperty("memberId", member.id);
    });

    it("8.2.2: Назначение когорты на активность", async () => {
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

      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Test Cohort",
          type: "students",
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/assignments",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          activityId: activity.id,
          participantGroupId: cohort.id,
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("activityId", activity.id);
      expect(response.data).toHaveProperty("participantGroupId", cohort.id);
    });

    it("8.2.3: Валидация (обязательно activityId)", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      const user = await createTestUser({
        login: "member",
        email: "member@test.com",
        password: "password123",
        fullName: "Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/assignments",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          memberId: member.id,
        },
      });

      expect(response.status).toBe(400);
    });

    it("8.2.4: Валидация (обязательно memberId или participantGroupId)", async () => {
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
        method: "POST",
        path: "/api/assignments",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          activityId: activity.id,
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe("8.3. Удаление назначения", () => {
    it("8.3.1: Удаление назначения", async () => {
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

      const user = await createTestUser({
        login: "member",
        email: "member@test.com",
        password: "password123",
        fullName: "Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const [assignment] = await db
        .insert(schema.activityAssignments)
        .values({
          activityId: activity.id,
          memberId: member.id,
        })
        .returning();

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/assignments/${assignment.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что назначение удалено
      const [deletedAssignment] = await db
        .select()
        .from(schema.activityAssignments)
        .where(eq(schema.activityAssignments.id, assignment.id))
        .limit(1);

      expect(deletedAssignment).toBeUndefined();
    });
  });
});
