import { describe, it, expect } from "vitest";
import { createTestApp } from "../../helpers/app";
import { testRequest } from "../../helpers/request";
import { createTestEnvironment, createTestUser, addUserToOrganization } from "../../helpers/auth";
import { getTestDb } from "../../helpers/db";
import * as schema from "@shared/schema";
import { eq } from "drizzle-orm";

describe("Раздел 5: Когорты (Cohorts / Participant Groups)", () => {
  describe("5.1. Получение списка когорт", () => {
    it("5.1.1: Успешное получение списка", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Test Cohort",
          type: "students",
          description: "Test description",
          tags: ["tag1", "tag2"],
          isArchived: false,
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: "/api/cohorts",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      
      const c = response.data.find((co: any) => co.id === cohort.id);
      expect(c).toBeDefined();
      expect(c).toHaveProperty("id");
      expect(c).toHaveProperty("name", "Test Cohort");
      expect(c).toHaveProperty("type", "students");
    });
  });

  describe("5.2. Получение одной когорты", () => {
    it("5.2.1: Успешное получение", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Test Cohort",
          type: "students",
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/cohorts/${cohort.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("id", cohort.id);
      expect(response.data).toHaveProperty("name", "Test Cohort");
    });
  });

  describe("5.3. Получение участников когорты", () => {
    it("5.3.1: Успешное получение участников", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Test Cohort",
          type: "students",
        })
        .returning();

      const user = await createTestUser({
        login: "cohortmember",
        email: "cohortmember@test.com",
        password: "password123",
        fullName: "Cohort Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.participantGroupMembers).values({
        participantGroupId: cohort.id,
        memberId: member.id,
      });

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/cohorts/${cohort.id}/members`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      expect(response.data.length).toBe(1);
      expect(response.data[0]).toHaveProperty("id");
    });

    it("5.3.2: Пустая когорта", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Empty Cohort",
          type: "students",
        })
        .returning();

      const response = await testRequest(app, {
        method: "GET",
        path: `/api/cohorts/${cohort.id}/members`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data)).toBe(true);
      expect(response.data.length).toBe(0);
    });
  });

  describe("5.5. Создание когорты", () => {
    it("5.5.1: Создание с минимальными данными", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/cohorts",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "New Cohort",
          type: "students",
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("id");
      expect(response.data).toHaveProperty("name", "New Cohort");
      expect(response.data).toHaveProperty("type", "students");
    });

    it("5.5.2: Создание с полными данными", async () => {
      const app = createTestApp();
      const { token } = await createTestEnvironment();

      const response = await testRequest(app, {
        method: "POST",
        path: "/api/cohorts",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "Full Cohort",
          type: "mixed",
          description: "Full description",
          tags: ["tag1", "tag2"],
        },
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty("name", "Full Cohort");
      expect(response.data).toHaveProperty("type", "mixed");
      expect(response.data).toHaveProperty("description", "Full description");
      expect(response.data).toHaveProperty("tags");
      expect(Array.isArray(response.data.tags)).toBe(true);
    });
  });

  describe("5.6. Обновление когорты", () => {
    it("5.6.1: Обновление данных", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Original Name",
          type: "students",
        })
        .returning();

      const response = await testRequest(app, {
        method: "PATCH",
        path: `/api/cohorts/${cohort.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          name: "Updated Name",
          description: "Updated description",
        },
      });

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty("name", "Updated Name");
      expect(response.data).toHaveProperty("description", "Updated description");
    });
  });

  describe("5.7. Удаление когорты", () => {
    it("5.7.1: Удаление без зависимостей", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "To Delete",
          type: "students",
        })
        .returning();

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/cohorts/${cohort.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что когорта удалена
      const [deletedCohort] = await db
        .select()
        .from(schema.participantGroups)
        .where(eq(schema.participantGroups.id, cohort.id))
        .limit(1);

      expect(deletedCohort).toBeUndefined();
    });
  });

  describe("5.8. Архивация когорты", () => {
    it("5.8.1: Успешная архивация", async () => {
      const app = createTestApp();
      const { token, organization } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "To Archive",
          type: "students",
          isArchived: false,
        })
        .returning();

      const response = await testRequest(app, {
        method: "POST",
        path: `/api/cohorts/${cohort.id}/archive`,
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

  describe("5.9. Управление участниками когорты", () => {
    it("5.9.1: Добавление участников", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Test Cohort",
          type: "students",
        })
        .returning();

      const user = await createTestUser({
        login: "newmember",
        email: "newmember@test.com",
        password: "password123",
        fullName: "New Member",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      const response = await testRequest(app, {
        method: "POST",
        path: `/api/cohorts/${cohort.id}/members`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          memberIds: [member.id],
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что участник добавлен
      const [groupMember] = await db
        .select()
        .from(schema.participantGroupMembers)
        .where(eq(schema.participantGroupMembers.participantGroupId, cohort.id))
        .limit(1);

      expect(groupMember).toBeDefined();
      expect(groupMember.memberId).toBe(member.id);
    });

    it("5.9.2: Удаление участника из когорты", async () => {
      const app = createTestApp();
      const { token, organization, role } = await createTestEnvironment();

      const db = getTestDb();
      const [cohort] = await db
        .insert(schema.participantGroups)
        .values({
          organizationId: organization.id,
          name: "Test Cohort",
          type: "students",
        })
        .returning();

      const user = await createTestUser({
        login: "toremove",
        email: "toremove@test.com",
        password: "password123",
        fullName: "To Remove",
      });

      const member = await addUserToOrganization({
        userId: user.id,
        organizationId: organization.id,
        roleId: role.id,
      });

      await db.insert(schema.participantGroupMembers).values({
        participantGroupId: cohort.id,
        memberId: member.id,
      });

      const response = await testRequest(app, {
        method: "DELETE",
        path: `/api/cohorts/${cohort.id}/members/${member.id}`,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      expect(response.status).toBe(200);

      // Проверяем, что участник удален
      const [deletedMember] = await db
        .select()
        .from(schema.participantGroupMembers)
        .where(eq(schema.participantGroupMembers.participantGroupId, cohort.id))
        .limit(1);

      expect(deletedMember).toBeUndefined();
    });
  });
});
