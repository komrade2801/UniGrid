import { HTTPException } from "hono/http-exception";
import { verify } from "argon2";
import { SignJWT } from "jose";
import { eq, and, or, isNull } from "drizzle-orm";
import { getDb, schema } from "../../db/index.js";
import { env } from "../../lib/env";
import type { AppContext } from "../../lib/types";
import type { LoginDto, AuthResponse, UserProfileResponse } from "./dto";
import { getMemberIdByUserAndOrg, getMemberWithPermissions } from "../../lib/access-control";

/**
 * Обработчик входа в систему
 * POST /auth/login
 */
export async function loginHandler(
  c: AppContext,
  body: LoginDto
): Promise<Response> {
  const db = getDb();
  const identifier = body.identifier.trim();

  // Поиск пользователя по логину, email или телефону
  const [user] = await db
    .select()
    .from(schema.users)
    .where(
      or(
        eq(schema.users.login, identifier),
        eq(schema.users.email, identifier),
        eq(schema.users.phone, identifier)
      )
    )
    .limit(1);

  if (!user || !user.passwordHash) {
    throw new HTTPException(401, { message: "Неверный логин, email, телефон или пароль" });
  }

  // Проверка пароля
  try {
    const isValid = await verify(user.passwordHash, body.password);
    if (!isValid) {
      throw new HTTPException(401, { message: "Неверный логин, email, телефон или пароль" });
    }
  } catch (error) {
    if (error instanceof HTTPException) {
      throw error;
    }
    throw new HTTPException(401, { message: "Неверный логин, email, телефон или пароль" });
  }

  // Поиск первой активной организации пользователя
  // Обрабатываем NULL как активный для обратной совместимости
  const [member] = await db
    .select({
      organizationId: schema.organizationMembers.organizationId,
      isActive: schema.organizationMembers.isActive,
    })
    .from(schema.organizationMembers)
    .where(
      and(
        eq(schema.organizationMembers.userId, user.id),
        // isActive = true ИЛИ isActive IS NULL (для обратной совместимости)
        or(
          eq(schema.organizationMembers.isActive, true),
          isNull(schema.organizationMembers.isActive)
        )
      )
    )
    .limit(1);

  if (!member) {
    throw new HTTPException(403, {
      message: "Пользователь не привязан ни к одной активной организации или аккаунт деактивирован",
    });
  }

  // Генерация JWT токена
  const secret = new TextEncoder().encode(env.JWT_SECRET);
  const token = await new SignJWT({
    userId: user.id,
    organizationId: member.organizationId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d") // Токен действителен 7 дней
    .sign(secret);

  // Возврат прямых данных (без обертки)
  const response: AuthResponse = {
    token,
    user,
  };

  return c.json(response);
}

/**
 * Обработчик получения текущего пользователя
 * GET /auth/me
 */
export async function meHandler(c: AppContext): Promise<Response> {
  const db = getDb();
  const user = c.get("user");

  if (!user) {
    throw new HTTPException(401, { message: "Не авторизован" });
  }

  // Поиск пользователя в БД
  const [dbUser] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, user.userId))
    .limit(1);

  if (!dbUser) {
    throw new HTTPException(404, { message: "Пользователь не найден" });
  }

  // Загрузка всех организаций пользователя с ролями
  const members = await db
    .select({
      organizationId: schema.organizationMembers.organizationId,
      roleId: schema.organizationMembers.roleId,
      isActive: schema.organizationMembers.isActive,
      organizationName: schema.organizations.name,
      roleName: schema.roles.name,
    })
    .from(schema.organizationMembers)
    .innerJoin(
      schema.organizations,
      eq(
        schema.organizationMembers.organizationId,
        schema.organizations.id
      )
    )
    .leftJoin(
      schema.roles,
      eq(schema.organizationMembers.roleId, schema.roles.id)
    )
    .where(eq(schema.organizationMembers.userId, user.userId));

  // Получаем разрешения для активной организации (из токена)
  // Проверяем, что пользователь активен в организации
  const activeMemberId = await getMemberIdByUserAndOrg(user.userId, user.organizationId);
  if (!activeMemberId) {
    throw new HTTPException(403, {
      message: "Аккаунт деактивирован или пользователь не является активным членом организации",
    });
  }

  const memberWithPerms = await getMemberWithPermissions(activeMemberId);
  const effectivePermissions = memberWithPerms?.effectivePermissions || null;

  // Формирование ответа
  const response: UserProfileResponse = {
    user: dbUser,
    memberId: activeMemberId,
    organizations: members.map((m) => ({
      id: m.organizationId,
      name: m.organizationName,
      roleId: m.roleId,
      roleName: m.roleName,
      isActive: Boolean(m.isActive),
    })),
    effectivePermissions,
  };

  return c.json(response);
}
