import type { Context } from "hono";
import { getDb } from "../../db/index.js";
import { users, organizationMembers, roles, payments, attendance, activityAssignments, organizations, userRelationships } from "@shared/schema";
import { eq, and, sql, count, inArray } from "drizzle-orm";
import { hash } from "argon2";
import { createMemberDto, updateMemberDto } from "./dto.js";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";

const db = getDb();

/**
 * GET /api/participants
 * Получить список всех членов организации
 */
export async function listMembersHandler(c: Context) {
  try {
    const organizationId = c.get("organizationId");
    
    console.log(`[OrgMembers] GET /api/participants - orgId: ${organizationId}`);
    
    if (!organizationId) {
      console.error(`[OrgMembers] Organization ID не найден в контексте`);
      return c.json({ error: "Organization ID не найден" }, 400);
    }

    // Получаем всех членов организации с JOIN на users и roles
    const members = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
        login: users.login,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: roles.name,
        roleId: organizationMembers.roleId,
        isActive: organizationMembers.isActive,
        createdAt: organizationMembers.createdAt,
        userId: organizationMembers.userId,
        profileData: users.profileData,
        internalProfileData: organizationMembers.internalProfileData,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(eq(organizationMembers.organizationId, organizationId));

    // Получаем информацию о родителях для учеников
    const studentUserIds = members
      .filter((m) => m.role === "Student")
      .map((m) => m.userId);
    
    const parentRelations = studentUserIds.length > 0
      ? await db
          .select({
            childId: userRelationships.childId,
            parentId: userRelationships.parentId,
          })
          .from(userRelationships)
          .where(inArray(userRelationships.childId, studentUserIds))
      : [];

    // Получаем информацию о родителях (email и phone)
    const parentUserIds = parentRelations.map((r) => r.parentId);
    const parentUsers = parentUserIds.length > 0
      ? await db
          .select({
            id: users.id,
            email: users.email,
            phone: users.phone,
          })
          .from(users)
          .where(inArray(users.id, parentUserIds))
      : [];

    const parentMap = new Map(
      parentUsers.map((p) => [p.id, { email: p.email, phone: p.phone }])
    );
    const childToParentMap = new Map(
      parentRelations.map((r) => [r.childId, r.parentId])
    );

    // Получаем информацию о привязанных учениках для родителей
    const parentUserIdsForChildren = members
      .filter((m) => m.role === "Parent")
      .map((m) => m.userId);
    
    const childRelations = parentUserIdsForChildren.length > 0
      ? await db
          .select({
            parentId: userRelationships.parentId,
            childId: userRelationships.childId,
          })
          .from(userRelationships)
          .where(inArray(userRelationships.parentId, parentUserIdsForChildren))
      : [];

    // Получаем memberId для привязанных учеников
    const childUserIds = childRelations.map((r) => r.childId);
    const childMembers = childUserIds.length > 0
      ? await db
          .select({
            userId: organizationMembers.userId,
            memberId: organizationMembers.id,
          })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.organizationId, organizationId),
              inArray(organizationMembers.userId, childUserIds)
            )
          )
      : [];

    const userIdToMemberIdMap = new Map(
      childMembers.map((m) => [m.userId, m.memberId])
    );
    const parentToChildMap = new Map(
      childRelations.map((r) => [r.parentId, userIdToMemberIdMap.get(r.childId) || null]).filter(([_, memberId]) => memberId !== null)
    );

    // Трансформируем для удобства фронтенда
    const transformedMembers = members.map((m) => {
      const parentId = childToParentMap.get(m.userId);
      const parentInfo = parentId ? parentMap.get(parentId) : null;
      const childId = parentToChildMap.get(m.userId) || null;

      return {
        id: m.id,
        fullName: m.fullName,
        login: m.login,
        email: m.email,
        phone: m.phone,
        avatarUrl: m.avatarUrl,
        role: m.role,
        roleId: m.roleId,
        isActive: m.isActive,
        createdAt: m.createdAt,
        userId: m.userId,
        // Извлекаем из profileData
        bio: m.profileData?.bio ?? null,
        telegram: m.profileData?.telegram ?? null,
        theme: m.profileData?.theme ?? null,
        birthDate: m.profileData?.birthDate ?? null,
        // Извлекаем из internalProfileData
        position: m.internalProfileData?.position ?? null,
        notes: m.internalProfileData?.notes ?? null,
        // Информация о родителе (только для учеников)
        parent: parentInfo ? {
          email: parentInfo.email,
          phone: parentInfo.phone,
        } : null,
        // ID привязанного ученика (только для родителей)
        childId: childId,
      };
    });

    return c.json(transformedMembers);
  } catch (error) {
    console.error("Error fetching members:", error);
    return c.json({ error: "Не удалось получить список участников" }, 500);
  }
}

/**
 * GET /api/participants/:id
 * Получить одного члена организации по ID
 */
export async function getMemberHandler(c: Context) {
  try {
    const memberId = c.req.param("id");
    const organizationId = c.get("organizationId");

    const [member] = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
        login: users.login,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: roles.name,
        roleId: organizationMembers.roleId,
        isActive: organizationMembers.isActive,
        createdAt: organizationMembers.createdAt,
        userId: organizationMembers.userId,
        profileData: users.profileData,
        internalProfileData: organizationMembers.internalProfileData,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.id, memberId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!member) {
      return c.json({ error: "Участник не найден" }, 404);
    }

    // Получаем информацию о родителе, если это ученик
    let parentInfo = null;
    if (member.role === "Student") {
      const [parentRelation] = await db
        .select({
          parentId: userRelationships.parentId,
        })
        .from(userRelationships)
        .where(eq(userRelationships.childId, member.userId))
        .limit(1);

      if (parentRelation) {
        const [parentUser] = await db
          .select({
            email: users.email,
            phone: users.phone,
          })
          .from(users)
          .where(eq(users.id, parentRelation.parentId))
          .limit(1);

        if (parentUser) {
          parentInfo = {
            email: parentUser.email,
            phone: parentUser.phone,
          };
        }
      }
    }

    // Получаем информацию о привязанном ученике, если это родитель
    let childId = null;
    if (member.role === "Parent") {
      const [childRelation] = await db
        .select({
          childId: userRelationships.childId,
        })
        .from(userRelationships)
        .where(eq(userRelationships.parentId, member.userId))
        .limit(1);

      if (childRelation) {
        // Получаем memberId для привязанного ученика
        const [childMember] = await db
          .select({
            id: organizationMembers.id,
          })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.userId, childRelation.childId),
              eq(organizationMembers.organizationId, organizationId)
            )
          )
          .limit(1);

        if (childMember) {
          childId = childMember.id;
        }
      }
    }

    return c.json({
      ...member,
      bio: member.profileData?.bio ?? null,
      telegram: member.profileData?.telegram ?? null,
      theme: member.profileData?.theme ?? null,
      birthDate: member.profileData?.birthDate ?? null,
      position: member.internalProfileData?.position ?? null,
      notes: member.internalProfileData?.notes ?? null,
      // Информация о родителе (только для учеников)
      parent: parentInfo,
      // ID привязанного ученика (только для родителей)
      childId: childId,
    });
  } catch (error) {
    console.error("Error fetching member:", error);
    return c.json({ error: "Не удалось получить участника" }, 500);
  }
}

/**
 * POST /api/participants
 * Создать нового члена организации
 */
export async function createMemberHandler(c: Context) {
  try {
    const organizationId = c.get("organizationId");
    const body = await c.req.json();

    console.log(`[OrgMembers] POST /api/participants - orgId: ${organizationId}, login: ${body.login}`);

    // Валидация
    const validatedData = createMemberDto.parse(body);

    // 1. Проверяем, существует ли пользователь с таким login
    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.login, validatedData.login))
      .limit(1);

    let userId: string;

    if (existingUser) {
      // Пользователь существует - проверяем, есть ли он уже в организации
      const [existingMember] = await db
        .select()
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.userId, existingUser.id),
            eq(organizationMembers.organizationId, organizationId)
          )
        )
        .limit(1);

      if (existingMember) {
        // Пользователь уже является членом организации
        return c.json(
          { error: "Пользователь уже является членом организации" },
          400
        );
      }

      // Пользователь существует, но не в организации - добавляем его
      userId = existingUser.id;

      // Проверяем email (если указан) - должен совпадать с существующим пользователем
      if (validatedData.email && existingUser.email && validatedData.email !== existingUser.email) {
        return c.json(
          { error: "Email не совпадает с существующим пользователем" },
          400
        );
      }

      // Проверяем, не занят ли email другим пользователем (если указан новый email)
      if (validatedData.email && !existingUser.email) {
        const [userWithEmail] = await db
          .select()
          .from(users)
          .where(eq(users.email, validatedData.email))
          .limit(1);

        if (userWithEmail && userWithEmail.id !== existingUser.id) {
          return c.json(
            { error: "Данный email уже используется другим пользователем" },
            409
          );
        }
      }

      // Добавляем существующего пользователя в организацию
      // Пароль НЕ обновляем (безопасность - только владелец может менять пароль)
      try {
        await db
          .insert(organizationMembers)
          .values({
            organizationId,
            userId: existingUser.id,
            roleId: validatedData.roleId,
            isActive: true,
            internalProfileData: validatedData.internalProfileData || {},
          });
      } catch (dbError: any) {
        // Обработка race condition - если между проверкой и вставкой пользователь был добавлен
        if (dbError?.code === "23505") {
          const constraint = dbError?.constraint || "";
          if (constraint.includes("organization_members") || constraint.includes("organization_id") || constraint.includes("user_id")) {
            return c.json(
              { error: "Пользователь уже является членом организации" },
              400
            );
          }
        }
        throw dbError;
      }

      // Обновляем email, если он был указан и отличается от текущего
      if (validatedData.email && validatedData.email !== existingUser.email) {
        await db
          .update(users)
          .set({ email: validatedData.email })
          .where(eq(users.id, existingUser.id));
      }

    } else {
      // Пользователя не существует - создаем нового
      
      // Проверяем email на глобальную уникальность (если указан)
      if (validatedData.email) {
        const [userWithEmail] = await db
          .select()
          .from(users)
          .where(eq(users.email, validatedData.email))
          .limit(1);

        if (userWithEmail) {
          return c.json(
            { error: "Данный email уже используется другим пользователем" },
            409
          );
        }
      }

      // Создаем нового пользователя
      const passwordHash = await hash(validatedData.password);

      try {
        const [newUser] = await db
          .insert(users)
          .values({
            login: validatedData.login,
            email: validatedData.email || null,
            passwordHash,
            fullName: validatedData.fullName,
            phone: validatedData.phone || null,
            avatarUrl: validatedData.avatarUrl || null,
            profileData: validatedData.profileData || {},
          })
          .returning();

        userId = newUser.id;

        // Создаем запись в organization_members
        await db
          .insert(organizationMembers)
          .values({
            organizationId,
            userId: newUser.id,
            roleId: validatedData.roleId,
            isActive: true,
            internalProfileData: validatedData.internalProfileData || {},
          });
      } catch (dbError: any) {
        // Обработка ошибок уникальности от БД (race condition)
        if (dbError?.code === "23505") {
          const constraint = dbError?.constraint || "";
          if (constraint.includes("login") || constraint.includes("users_login")) {
            return c.json({ error: "Данный логин уже занят другим пользователем" }, 409);
          }
          if (constraint.includes("email") || constraint.includes("users_email")) {
            return c.json({ error: "Данный email уже используется другим пользователем" }, 409);
          }
          if (constraint.includes("phone") || constraint.includes("users_phone")) {
            return c.json({ error: "Данный телефон уже используется другим пользователем" }, 409);
          }
          if (constraint.includes("organization_members")) {
            return c.json(
              { error: "Пользователь уже является членом организации" },
              400
            );
          }
          return c.json({ error: "Нарушение уникальности данных" }, 409);
        }
        throw dbError;
      }
    }

    // 4. Если указан childId и роль Parent, создаем связь родитель-ребенок
    if (validatedData.childId) {
      // Проверяем, что роль действительно Parent
      const [memberRole] = await db
        .select({ name: roles.name })
        .from(roles)
        .where(eq(roles.id, validatedData.roleId))
        .limit(1);

      if (memberRole?.name === "Parent") {
        // Получаем userId созданного родителя
        const [parentMember] = await db
          .select({ userId: organizationMembers.userId })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.userId, userId),
              eq(organizationMembers.organizationId, organizationId)
            )
          )
          .limit(1);

        if (parentMember) {
          // Получаем userId ученика из childId (memberId)
          const [childMember] = await db
            .select({ userId: organizationMembers.userId })
            .from(organizationMembers)
            .where(
              and(
                eq(organizationMembers.id, validatedData.childId),
                eq(organizationMembers.organizationId, organizationId)
              )
            )
            .limit(1);

          if (childMember) {
            // Проверяем, что ученик действительно имеет роль Student
            const [childMemberWithRole] = await db
              .select({ 
                name: roles.name 
              })
              .from(organizationMembers)
              .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
              .where(eq(organizationMembers.id, validatedData.childId))
              .limit(1);
            
            const childRole = childMemberWithRole;

            if (childRole?.name === "Student") {
              // Создаем связь родитель-ребенок
              try {
                await db
                  .insert(userRelationships)
                  .values({
                    parentId: parentMember.userId,
                    childId: childMember.userId,
                    relationshipType: "parent",
                  });
              } catch (relError: any) {
                // Игнорируем ошибку, если связь уже существует (23505 - unique violation)
                if (relError?.code !== "23505") {
                  console.error("Error creating parent-child relationship:", relError);
                  // Не прерываем создание пользователя, только логируем ошибку
                }
              }
            }
          }
        }
      }
    }

    // 5. Получаем полную информацию о созданном члене
    const [createdMember] = await db
      .select({
        id: organizationMembers.id,
        name: users.fullName,
        login: users.login,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: roles.name,
        roleId: organizationMembers.roleId,
        isActive: organizationMembers.isActive,
        createdAt: organizationMembers.createdAt,
        profileData: users.profileData,
        internalProfileData: organizationMembers.internalProfileData,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .limit(1);

    return c.json({
      ...createdMember,
      bio: createdMember.profileData?.bio ?? null,
      telegram: createdMember.profileData?.telegram ?? null,
      position: createdMember.internalProfileData?.position ?? null,
    }, 201);
  } catch (error: any) {
    console.error("Error creating member:", error);
    
    // Обработка ошибок валидации Zod
    if (error instanceof ZodError) {
      console.error("[OrgMembers] Ошибка валидации:", error.errors);
      return c.json({ 
        error: "Ошибка валидации", 
        details: error.errors 
      }, 400);
    }
    
    // Обработка ошибок уникальности PostgreSQL (23505 - unique_violation)
    if (error?.code === "23505") {
      const constraint = error?.constraint || "";
      if (constraint.includes("login") || constraint.includes("users_login")) {
        return c.json({ error: "Данный логин уже занят другим пользователем" }, 409);
      }
      if (constraint.includes("email") || constraint.includes("users_email")) {
        return c.json({ error: "Данный email уже используется другим пользователем" }, 409);
      }
      if (constraint.includes("phone") || constraint.includes("users_phone")) {
        return c.json({ error: "Данный телефон уже используется другим пользователем" }, 409);
      }
      if (constraint.includes("organization_members")) {
        return c.json(
          { error: "Пользователь уже является членом организации" },
          400
        );
      }
      return c.json({ error: "Нарушение уникальности данных" }, 409);
    }
    
    return c.json({ error: "Не удалось создать участника" }, 500);
  }
}

/**
 * PUT /api/participants/:id
 * Обновить члена организации
 */
export async function updateMemberHandler(c: Context) {
  try {
    const memberId = c.req.param("id");
    const organizationId = c.get("organizationId");
    const body = await c.req.json();

    // Валидация
    const validatedData = updateMemberDto.parse(body);

    // Проверяем, существует ли член организации
    const [existingMember] = await db
      .select({
        id: organizationMembers.id,
        userId: organizationMembers.userId,
        internalProfileData: organizationMembers.internalProfileData,
      })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.id, memberId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!existingMember) {
      return c.json({ error: "Участник не найден" }, 404);
    }

    // Получаем текущие данные пользователя для слияния
    const [currentUser] = await db
      .select({
        profileData: users.profileData,
      })
      .from(users)
      .where(eq(users.id, existingMember.userId))
      .limit(1);

    // Обновляем данные пользователя
    const userUpdateData: any = {};
    if (validatedData.fullName) userUpdateData.fullName = validatedData.fullName;
    if (validatedData.phone !== undefined) userUpdateData.phone = validatedData.phone;
    if (validatedData.avatarUrl !== undefined) userUpdateData.avatarUrl = validatedData.avatarUrl;

    // Обработка login: проверяем уникальность
    if (validatedData.login) {
      const [existingUserWithLogin] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.login, validatedData.login),
            // Исключаем текущего пользователя из проверки
            sql`${users.id} != ${existingMember.userId}`
          )
        )
        .limit(1);

      if (existingUserWithLogin) {
        return c.json({ error: "Логин уже используется другим пользователем" }, 409);
      }

      userUpdateData.login = validatedData.login;
    }

    // Обработка email: проверяем уникальность (только если email передан и не пустой)
    if (validatedData.email !== undefined && validatedData.email !== null && validatedData.email !== "") {
      const [existingUserWithEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.email, validatedData.email),
            // Исключаем текущего пользователя из проверки
            sql`${users.id} != ${existingMember.userId}`
          )
        )
        .limit(1);

      if (existingUserWithEmail) {
        return c.json({ error: "Email уже используется другим пользователем" }, 409);
      }

      userUpdateData.email = validatedData.email;
    }
    // Если email undefined или пустая строка (преобразована в undefined), не обновляем поле

    // Обработка пароля: хешируем, если указан
    if (validatedData.password && validatedData.password.length > 0) {
      const passwordHash = await hash(validatedData.password);
      userUpdateData.passwordHash = passwordHash;
    }

    // Обновляем profileData (слияние с существующими данными)
    if (validatedData.profileData) {
      const currentProfileData = currentUser?.profileData || {};
      userUpdateData.profileData = {
        ...currentProfileData,
        ...validatedData.profileData,
      };
    }

    if (Object.keys(userUpdateData).length > 0) {
      await db
        .update(users)
        .set(userUpdateData)
        .where(eq(users.id, existingMember.userId));
    }

    // Обновляем данные члена организации
    const memberUpdateData: any = {};
    if (validatedData.roleId) memberUpdateData.roleId = validatedData.roleId;
    if (validatedData.isActive !== undefined) memberUpdateData.isActive = validatedData.isActive;

    // Обновляем internalProfileData (слияние с существующими данными)
    if (validatedData.internalProfileData) {
      const currentInternalProfile = existingMember.internalProfileData || {};
      memberUpdateData.internalProfileData = {
        ...currentInternalProfile,
        ...validatedData.internalProfileData,
      };
    }

    if (Object.keys(memberUpdateData).length > 0) {
      await db
        .update(organizationMembers)
        .set(memberUpdateData)
        .where(eq(organizationMembers.id, memberId));
    }

    // Обработка привязки к ученику для родителя
    if (validatedData.childId !== undefined) {
      // Получаем текущую роль участника
      const [currentMemberWithRole] = await db
        .select({
          role: roles.name,
        })
        .from(organizationMembers)
        .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
        .where(eq(organizationMembers.id, memberId))
        .limit(1);

      const currentRole = validatedData.roleId 
        ? (await db
            .select({ name: roles.name })
            .from(roles)
            .where(eq(roles.id, validatedData.roleId))
            .limit(1))[0]?.name
        : currentMemberWithRole?.role;

      if (currentRole === "Parent") {
        // Удаляем старую привязку, если она есть
        await db
          .delete(userRelationships)
          .where(eq(userRelationships.parentId, existingMember.userId));

        // Если указан новый childId, создаем новую привязку
        if (validatedData.childId) {
          // Получаем userId ученика из childId (memberId)
          const [childMember] = await db
            .select({ userId: organizationMembers.userId })
            .from(organizationMembers)
            .where(
              and(
                eq(organizationMembers.id, validatedData.childId),
                eq(organizationMembers.organizationId, organizationId)
              )
            )
            .limit(1);

          if (childMember) {
            // Проверяем, что ученик действительно имеет роль Student
            const [childMemberWithRole] = await db
              .select({ name: roles.name })
              .from(organizationMembers)
              .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
              .where(eq(organizationMembers.id, validatedData.childId))
              .limit(1);

            if (childMemberWithRole?.name === "Student") {
              // Создаем связь родитель-ребенок
              try {
                await db
                  .insert(userRelationships)
                  .values({
                    parentId: existingMember.userId,
                    childId: childMember.userId,
                    relationshipType: "parent",
                  });
              } catch (relError: any) {
                // Игнорируем ошибку, если связь уже существует (23505 - unique violation)
                if (relError?.code !== "23505") {
                  console.error("Error updating parent-child relationship:", relError);
                }
              }
            }
          }
        }
      }
    }

    // Получаем обновленные данные
    const [updatedMember] = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
        login: users.login,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: roles.name,
        roleId: organizationMembers.roleId,
        isActive: organizationMembers.isActive,
        createdAt: organizationMembers.createdAt,
        userId: organizationMembers.userId,
        profileData: users.profileData,
        internalProfileData: organizationMembers.internalProfileData,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(eq(organizationMembers.id, memberId))
      .limit(1);

    // Получаем информацию о привязанном ученике, если это родитель
    let childId = null;
    if (updatedMember.role === "Parent") {
      const [childRelation] = await db
        .select({
          childId: userRelationships.childId,
        })
        .from(userRelationships)
        .where(eq(userRelationships.parentId, updatedMember.userId))
        .limit(1);

      if (childRelation) {
        // Получаем memberId для привязанного ученика
        const [childMember] = await db
          .select({
            id: organizationMembers.id,
          })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.userId, childRelation.childId),
              eq(organizationMembers.organizationId, organizationId)
            )
          )
          .limit(1);

        if (childMember) {
          childId = childMember.id;
        }
      }
    }

    return c.json({
      ...updatedMember,
      bio: updatedMember.profileData?.bio ?? null,
      telegram: updatedMember.profileData?.telegram ?? null,
      position: updatedMember.internalProfileData?.position ?? null,
      childId: childId,
    });
  } catch (error) {
    console.error("Error updating member:", error);
    if (error instanceof ZodError) {
      console.error("[OrgMembers] Ошибка валидации:", error.errors);
      return c.json({ 
        error: "Ошибка валидации", 
        details: error.errors 
      }, 400);
    }
    return c.json({ error: "Не удалось обновить участника" }, 500);
  }
}

/**
 * DELETE /api/participants/:id
 * Удалить члена организации
 */
export async function deleteMemberHandler(c: Context) {
  try {
    const memberId = c.req.param("id");
    const organizationId = c.get("organizationId");

    // Проверяем существование
    const [existingMember] = await db
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.id, memberId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!existingMember) {
      return c.json({ error: "Участник не найден" }, 404);
    }

    // 1. Проверка на наличие "Священных данных"
    // Платежи (как плательщик или получатель)
    const [payerStats] = await db.select({ count: count() }).from(payments).where(eq(payments.userPayerId, existingMember.userId));
    const [recipientStats] = await db.select({ count: count() }).from(payments).where(eq(payments.memberRecipientId, memberId));
    
    // Посещаемость (как ученик)
    // attendance.studentId ссылается на organizationMembers.id
    const [attendanceStats] = await db.select({ count: count() }).from(attendance).where(eq(attendance.studentId, memberId));

    if ((payerStats?.count ?? 0) > 0 || (recipientStats?.count ?? 0) > 0 || (attendanceStats?.count ?? 0) > 0) {
      return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "Участник имеет финансовую историю или посещаемость. Удаление невозможно. Рекомендуется деактивация (увольнение).",
        details: {
          payments: (payerStats?.count ?? 0) + (recipientStats?.count ?? 0),
          attendance: attendanceStats?.count ?? 0
        }
      }, 409);
    }

    // Удаляем члена организации
    await db
      .delete(organizationMembers)
      .where(eq(organizationMembers.id, memberId));

    return c.json({ success: true, message: "Участник удален" });
  } catch (error) {
    console.error("Error deleting member:", error);
    if (error instanceof Error && (error as any).code === '23503') {
       return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "Участник используется в других записях. Рекомендуется деактивация." 
      }, 409);
    }
    return c.json({ error: "Не удалось удалить участника" }, 500);
  }
}

/**
 * POST /api/participants/:id/deactivate
 * Деактивация (увольнение) сотрудника/ученика
 */
export async function deactivateMemberHandler(c: Context) {
  try {
    const memberId = c.req.param("id");
    const organizationId = c.get("organizationId");

    const [updatedMember] = await db
      .update(organizationMembers)
      .set({ isActive: false })
      .where(
        and(
          eq(organizationMembers.id, memberId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .returning();

    if (!updatedMember) return c.json({ error: "Участник не найден" }, 404);

    return c.json({ success: true, message: "Участник деактивирован" });
  } catch (error) {
    console.error("Error deactivating member:", error);
    return c.json({ error: "Не удалось деактивировать участника" }, 500);
  }
}

/**
 * POST /api/participants/:id/anonymize
 * GDPR: Анонимизация данных пользователя
 */
export async function anonymizeMemberHandler(c: Context) {
  try {
    const memberId = c.req.param("id");
    const organizationId = c.get("organizationId");

    // Получаем члена организации, чтобы найти userId
    const [member] = await db
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.id, memberId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!member) return c.json({ error: "Участник не найден" }, 404);

    // Деактивируем членство
    await db
      .update(organizationMembers)
      .set({ isActive: false })
      .where(eq(organizationMembers.id, memberId));

    // Анонимизируем пользователя
    const anonId = Math.floor(Math.random() * 100000);
    const anonEmail = `deleted_${anonId}_${Date.now()}@anon.system`;

    await db
      .update(users)
      .set({
        fullName: `Deleted User ${anonId}`,
        email: anonEmail,
        phone: null,
        avatarUrl: null,
        profileData: {},
        passwordHash: "deleted", // Invalid hash
      })
      .where(eq(users.id, member.userId));

    return c.json({ success: true, message: "Данные пользователя анонимизированы" });
  } catch (error) {
    console.error("Error anonymizing member:", error);
    return c.json({ error: "Не удалось анонимизировать данные" }, 500);
  }
}

/**
 * POST /api/public/register
 * Публичная регистрация нового участника (без авторизации)
 */
export async function publicRegisterHandler(c: Context) {
  try {
    // Получаем organizationId из query параметра
    const organizationId = c.req.query("organizationId");
    
    if (!organizationId) {
      return c.json({ error: "Organization ID обязателен" }, 400);
    }

    // Проверяем существование организации
    const [organization] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    if (!organization) {
      return c.json({ error: "Организация не найдена" }, 404);
    }

    const body = await c.req.json();
    console.log(`[OrgMembers] POST /api/public/register - orgId: ${organizationId}, login: ${body.login}`);

    // Валидация
    const validatedData = createMemberDto.parse(body);

    // 1. Проверяем, существует ли пользователь с таким login
    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.login, validatedData.login))
      .limit(1);

    if (existingUser) {
      return c.json(
        { error: "Данный логин уже занят другим пользователем" },
        409
      );
    }

    // 2. Создаем нового пользователя
    let userId: string;
    const passwordHash = await hash(validatedData.password);

    try {
      const [newUser] = await db
        .insert(users)
        .values({
          login: validatedData.login,
          email: validatedData.email || null,
          passwordHash,
          fullName: validatedData.fullName,
          phone: validatedData.phone || null,
          avatarUrl: validatedData.avatarUrl || null,
          profileData: validatedData.profileData || {},
        })
        .returning();

      userId = newUser.id;

      // 3. Создаем запись в organization_members
      await db
        .insert(organizationMembers)
        .values({
          organizationId,
          userId: newUser.id,
          roleId: validatedData.roleId,
          isActive: true,
          internalProfileData: validatedData.internalProfileData || {},
        });
    } catch (dbError: any) {
      // Обработка ошибок уникальности от БД
      if (dbError?.code === "23505") {
        const constraint = dbError?.constraint || "";
        if (constraint.includes("login") || constraint.includes("users_login")) {
          return c.json({ error: "Данный логин уже занят другим пользователем" }, 409);
        }
        if (constraint.includes("email") || constraint.includes("users_email")) {
          return c.json({ error: "Данный email уже используется другим пользователем" }, 409);
        }
        if (constraint.includes("phone") || constraint.includes("users_phone")) {
          return c.json({ error: "Данный телефон уже используется другим пользователем" }, 409);
        }
        return c.json({ error: "Нарушение уникальности данных" }, 409);
      }
      throw dbError;
    }

    // 4. Получаем полную информацию о созданном члене
    const [createdMember] = await db
      .select({
        id: organizationMembers.id,
        fullName: users.fullName,
        login: users.login,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: roles.name,
        roleId: organizationMembers.roleId,
        isActive: organizationMembers.isActive,
        createdAt: organizationMembers.createdAt,
        profileData: users.profileData,
        internalProfileData: organizationMembers.internalProfileData,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .leftJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.organizationId, organizationId)
        )
      )
      .limit(1);

    return c.json({
      ...createdMember,
      bio: createdMember.profileData?.bio ?? null,
      telegram: createdMember.profileData?.telegram ?? null,
      position: createdMember.internalProfileData?.position ?? null,
    }, 201);
  } catch (error: any) {
    console.error("Error in public registration:", error);
    
    // Обработка ошибок валидации Zod
    if (error instanceof ZodError) {
      console.error("[OrgMembers] Ошибка валидации:", error.errors);
      return c.json({ 
        error: "Ошибка валидации", 
        details: error.errors 
      }, 400);
    }
    
    // Обработка ошибок уникальности PostgreSQL
    if (error?.code === "23505") {
      const constraint = error?.constraint || "";
      if (constraint.includes("login") || constraint.includes("users_login")) {
        return c.json({ error: "Данный логин уже занят другим пользователем" }, 409);
      }
      if (constraint.includes("email") || constraint.includes("users_email")) {
        return c.json({ error: "Данный email уже используется другим пользователем" }, 409);
      }
      if (constraint.includes("phone") || constraint.includes("users_phone")) {
        return c.json({ error: "Данный телефон уже используется другим пользователем" }, 409);
      }
      return c.json({ error: "Нарушение уникальности данных" }, 409);
    }
    
    return c.json({ error: "Не удалось завершить регистрацию" }, 500);
  }
}