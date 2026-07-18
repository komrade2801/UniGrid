import { SignJWT } from "jose";
import { getTestDb } from "./db";
import * as schema from "@shared/schema";
import { hash } from "argon2";
import { eq } from "drizzle-orm";
import { env } from "../../src/lib/env";

/**
 * Создание тестового пользователя
 */
export async function createTestUser(data: {
  login: string;
  email?: string;
  password?: string;
  fullName: string;
}) {
  const db = getTestDb();
  const passwordHash = await hash(data.password || "testpassword123");
  
  const [user] = await db
    .insert(schema.users)
    .values({
      login: data.login,
      email: data.email || `${data.login}@test.com`,
      passwordHash,
      fullName: data.fullName,
      profileData: {},
    })
    .returning();
  
  return user;
}

/**
 * Создание тестовой организации
 */
export async function createTestOrganization(data: {
  name: string;
  ownerId: string;
}) {
  const db = getTestDb();
  
  const [org] = await db
    .insert(schema.organizations)
    .values({
      name: data.name,
      ownerId: data.ownerId,
      settings: { currency: "RUB" },
    })
    .returning();
  
  return org;
}

/**
 * Создание тестовой роли
 */
export async function createTestRole(data: {
  organizationId: string | null;
  name: string;
  permissionsConfig?: Record<string, unknown>;
}) {
  const db = getTestDb();
  
  const [role] = await db
    .insert(schema.roles)
    .values({
      organizationId: data.organizationId,
      name: data.name,
      permissionsConfig: data.permissionsConfig || {},
      isEditable: data.organizationId !== null,
    })
    .returning();
  
  return role;
}

/**
 * Добавление пользователя в организацию
 */
export async function addUserToOrganization(data: {
  userId: string;
  organizationId: string;
  roleId: string;
  isActive?: boolean;
}) {
  const db = getTestDb();
  
  const [member] = await db
    .insert(schema.organizationMembers)
    .values({
      userId: data.userId,
      organizationId: data.organizationId,
      roleId: data.roleId,
      isActive: data.isActive ?? true,
      customPermissionsOverride: {},
      internalProfileData: {},
    })
    .returning();
  
  return member;
}

/**
 * Генерация JWT токена для тестов
 */
export async function generateTestToken(data: {
  userId: string;
  organizationId: string;
}): Promise<string> {
  const secret = new TextEncoder().encode(env.JWT_SECRET);
  
  const token = await new SignJWT({
    userId: data.userId,
    organizationId: data.organizationId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
  
  return token;
}

/**
 * Создание полного тестового окружения (пользователь + организация + роль + членство)
 */
export async function createTestEnvironment(data?: {
  userLogin?: string;
  userName?: string;
  orgName?: string;
  roleName?: string;
}) {
  const userLogin = data?.userLogin || "testuser";
  const userName = data?.userName || "Test User";
  const orgName = data?.orgName || "Test Organization";
  const roleName = data?.roleName || "Owner";
  
  // Создаем пользователя
  const user = await createTestUser({
    login: userLogin,
    email: `${userLogin}@test.com`,
    password: "testpassword123",
    fullName: userName,
  });
  
  // Создаем организацию
  const org = await createTestOrganization({
    name: orgName,
    ownerId: user.id,
  });
  
  // Создаем роль
  const role = await createTestRole({
    organizationId: org.id,
    name: roleName,
    permissionsConfig: {
      participants: { view: true, create: true, edit: true, delete: true },
      activities: { view: true, create: true, edit: true, delete: true },
      events: { view: true, create: true, edit: true, delete: true },
      locations: { view: true, create: true, edit: true, delete: true },
      cohorts: { view: true, create: true, edit: true, delete: true },
      attendance: { view: true, edit: true },
      settings: { view: true, edit: true },
    },
  });
  
  // Добавляем пользователя в организацию
  const member = await addUserToOrganization({
    userId: user.id,
    organizationId: org.id,
    roleId: role.id,
    isActive: true,
  });
  
  // Генерируем токен
  const token = await generateTestToken({
    userId: user.id,
    organizationId: org.id,
  });
  
  return {
    user,
    organization: org,
    role,
    member,
    token,
  };
}
