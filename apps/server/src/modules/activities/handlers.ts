import type { Context } from "hono";
import { z } from "zod";
import { getDb } from "../../db/index.js";
import { activities, locations, events, attendance, payments } from "@shared/schema";
import { eq, and, gt, gte, lt, ne, count } from "drizzle-orm";
import { createActivityDto, updateActivityDto } from "./dto.js";
import { applyActivityScopeFilter } from "../../lib/scope-filtering.js";
import { canAccessActivity, getMemberWithPermissions } from "../../lib/access-control.js";
import { generateEventsForActivity, syncAttendanceForActivityEvents } from "../../lib/event-generator.js";

const db = getDb();

/**
 * GET /api/activities
 * Получить список активностей с применением scope-filtering
 */
export async function listActivitiesHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Применяем scope-фильтр
    const scopeFilter = await applyActivityScopeFilter(memberId, organizationId);

    if (!scopeFilter) {
      return c.json({ error: "Нет прав на просмотр активностей" }, 403);
    }

    // Получаем активности с JOIN на locations
    const activitiesList = await db
      .select({
        id: activities.id,
        organizationId: activities.organizationId,
        name: activities.name,
        defaultLocationId: activities.defaultLocationId,
        locationName: locations.name,
        scheduleConfig: activities.scheduleConfig,
        materials: activities.materials,
        isArchived: activities.isArchived,
      })
      .from(activities)
      .leftJoin(locations, eq(activities.defaultLocationId, locations.id))
      .where(scopeFilter);

    return c.json(activitiesList);
  } catch (error) {
    console.error("[Activities] GET /api/activities - Ошибка:", error);
    return c.json({ error: "Не удалось получить список активностей" }, 500);
  }
}

/**
 * GET /api/activities/:id
 * Получить одну активность по ID с проверкой доступа
 */
export async function getActivityHandler(c: Context) {
  try {
    const activityId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверка доступа
    const hasAccess = await canAccessActivity(memberId, activityId, "view");
    
    if (!hasAccess) {
      return c.json({ error: "Нет доступа к этой активности" }, 403);
    }

    const activity = await db
      .select({
        id: activities.id,
        organizationId: activities.organizationId,
        name: activities.name,
        defaultLocationId: activities.defaultLocationId,
        locationName: locations.name,
        scheduleConfig: activities.scheduleConfig,
        materials: activities.materials,
        isArchived: activities.isArchived,
      })
      .from(activities)
      .leftJoin(locations, eq(activities.defaultLocationId, locations.id))
      .where(eq(activities.id, activityId))
      .limit(1);

    if (activity.length === 0) {
      return c.json({ error: "Активность не найдена" }, 404);
    }

    return c.json(activity[0]);
  } catch (error) {
    console.error(`[Activities] GET /api/activities/:id - Ошибка:`, error);
    return c.json({ error: "Не удалось получить активность" }, 500);
  }
}

/**
 * POST /api/activities
 * Создать новую активность
 */
export async function createActivityHandler(c: Context) {
  try {
    const memberId = c.get("memberId");
    const organizationId = c.get("organizationId");

    if (!memberId || !organizationId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    // Проверка прав на создание (используем права groups)
    const member = await getMemberWithPermissions(memberId);
    if (!member?.effectivePermissions.groups?.create) {
      return c.json({ error: "Нет прав на создание активностей" }, 403);
    }

    const body = await c.req.json();
    const validatedData = createActivityDto.parse(body);

    const [newActivity] = await db
      .insert(activities)
      .values({
        organizationId,
        name: validatedData.name,
        defaultLocationId: validatedData.defaultLocationId,
        scheduleConfig: validatedData.scheduleConfig,
        materials: validatedData.materials,
        isArchived: validatedData.isArchived ?? false,
      })
      .returning();

    // Если есть расписание (RRULE), генерируем события на 30 дней вперед
    let generatedCount = 0;
    let warning: string | null = null;
    
    if (validatedData.scheduleConfig && (validatedData.scheduleConfig as any).rrule) {
      try {
        const horizonDate = new Date();
        horizonDate.setDate(horizonDate.getDate() + 30);
        generatedCount = await generateEventsForActivity(newActivity.id, horizonDate);
        console.log(`[Activities] Generated ${generatedCount} events for activity ${newActivity.id}`);
        
        // Предупреждение, если события не сгенерированы (не должно происходить, так как локация обязательна)
        if (generatedCount === 0 && !newActivity.defaultLocationId) {
          warning = "Секция создана, но события не сгенерированы: не указана локация по умолчанию";
        }
      } catch (error) {
        console.error(`[Activities] Error generating events for new activity ${newActivity.id}:`, error);
        warning = `Ошибка при генерации событий: ${error instanceof Error ? error.message : "Неизвестная ошибка"}`;
        // Не прерываем создание активности, только логируем ошибку
      }
    }

    // Возвращаем активность с дополнительной информацией о генерации событий
    const response: any = { ...newActivity };
    if (validatedData.scheduleConfig && (validatedData.scheduleConfig as any).rrule) {
      response.eventsGenerated = generatedCount;
      if (warning) {
        response.warning = warning;
      }
    }

    return c.json(response, 201);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(`[Activities] POST /api/activities - Ошибка валидации:`, error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error(`[Activities] POST /api/activities - Ошибка:`, error);
    if (error instanceof Error) {
      console.error(`[Activities] Error message:`, error.message);
      console.error(`[Activities] Error stack:`, error.stack);
    }
    return c.json({ error: "Не удалось создать активность", message: error instanceof Error ? error.message : "Неизвестная ошибка" }, 500);
  }
}

/**
 * PUT /api/activities/:id
 * Обновить активность
 */
export async function updateActivityHandler(c: Context) {
  try {
    const activityId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) {
      return c.json({ error: "Не авторизован" }, 401);
    }

    const hasAccess = await canAccessActivity(memberId, activityId, "edit");
    if (!hasAccess) {
      return c.json({ error: "Нет прав на редактирование этой активности" }, 403);
    }

    const body = await c.req.json();
    const validatedData = updateActivityDto.parse(body);

    // Получаем текущую активность для сравнения расписания
    const [currentActivity] = await db
      .select()
      .from(activities)
      .where(eq(activities.id, activityId))
      .limit(1);

    if (!currentActivity) {
      return c.json({ error: "Активность не найдена" }, 404);
    }

    const oldScheduleConfig = currentActivity.scheduleConfig as any;
    const newScheduleConfig = validatedData.scheduleConfig as any;
    
    // Проверяем, изменилось ли расписание
    const scheduleChanged = newScheduleConfig && 
      (oldScheduleConfig?.rrule !== newScheduleConfig?.rrule ||
       oldScheduleConfig?.startTime !== newScheduleConfig?.startTime ||
       oldScheduleConfig?.durationMinutes !== newScheduleConfig?.durationMinutes ||
       JSON.stringify(oldScheduleConfig?.activeRange) !== JSON.stringify(newScheduleConfig?.activeRange) ||
       oldScheduleConfig?.dtstart !== newScheduleConfig?.dtstart); // Для обратной совместимости

    // Проверяем, изменилось ли название
    const nameChanged = validatedData.name !== undefined && validatedData.name !== currentActivity.name;

    // Проверяем, изменилась ли локация
    const locationChanged = validatedData.defaultLocationId !== undefined && 
      validatedData.defaultLocationId !== currentActivity.defaultLocationId;

    // Проверяем, изменился ли цвет (materials.color)
    const oldMaterials = currentActivity.materials as any;
    const newMaterials = validatedData.materials as any;
    const colorChanged = newMaterials?.color !== undefined && 
      oldMaterials?.color !== newMaterials?.color;

    // DEBUG: Логируем данные для отладки
    console.log(`[Activities] PATCH /api/activities/${activityId} - Debug:`, {
      oldMaterials,
      newMaterials,
      oldColor: oldMaterials?.color,
      newColor: newMaterials?.color,
      colorChanged,
      nameChanged,
      locationChanged,
    });

    // Сохраняем старые значения для сравнения при синхронизации событий
    const oldName = currentActivity.name;
    const oldLocationId = currentActivity.defaultLocationId;
    const oldColor = oldMaterials?.color;

    // Для обновления: если defaultLocationId не указан, используем существующий из БД
    const updateData: any = {};
    if (validatedData.name !== undefined) updateData.name = validatedData.name;
    if (validatedData.defaultLocationId !== undefined) {
      updateData.defaultLocationId = validatedData.defaultLocationId;
    } else {
      // Если локация не указана в запросе, используем существующую
      updateData.defaultLocationId = currentActivity.defaultLocationId;
    }
    if (validatedData.scheduleConfig !== undefined) updateData.scheduleConfig = validatedData.scheduleConfig;
    if (validatedData.materials !== undefined) updateData.materials = validatedData.materials;
    if (validatedData.isArchived !== undefined) updateData.isArchived = validatedData.isArchived;

    const [updatedActivity] = await db
      .update(activities)
      .set(updateData)
      .where(eq(activities.id, activityId))
      .returning();

    if (!updatedActivity) {
      return c.json({ error: "Активность не найдена" }, 404);
    }

    // Если изменилось название, синхронизируем attendance и eventStaff для будущих событий
    if (nameChanged) {
      syncAttendanceForActivityEvents(activityId).catch(error => {
        console.error(`[Activities] Failed to sync attendance for activity ${activityId} after name change:`, error);
      });
    }

    // ===========================================
    // СИНХРОНИЗАЦИЯ ПАРАМЕТРОВ СОБЫТИЙ (Batch Edit)
    // ===========================================
    
    const syncStats = {
      titleUpdated: 0,
      locationUpdated: 0,
      colorUpdated: 0,
    };

    // 1. ЦВЕТ: Обновляем для ВСЕХ событий (прошлых и будущих) без проверки на локальные изменения
    // Цвет тренировки - это "мастер-цвет", который всегда должен быть одинаковым для всех событий серии
    // ВАЖНО: Синхронизируем цвет ВСЕГДА когда он передан (даже если не изменился), чтобы гарантировать консистентность
    const activityColor = newMaterials?.color || oldMaterials?.color;
    console.log(`[Activities] Color sync check: activityColor=${activityColor}, newMaterials?.color=${newMaterials?.color}, oldMaterials?.color=${oldMaterials?.color}`);
    if (activityColor) {
      try {
        // Получаем ВСЕ события этой тренировки (прошлые и будущие)
        const allActivityEvents = await db
          .select({ id: events.id, materials: events.materials })
          .from(events)
          .where(eq(events.activityId, activityId));

        // Обновляем цвет для каждого события
        for (const event of allActivityEvents) {
          const eventMaterials = (event.materials as any) || {};
          const updatedMaterials = {
            ...eventMaterials,
            color: activityColor,
          };

          await db
            .update(events)
            .set({ materials: updatedMaterials })
            .where(eq(events.id, event.id));
          
          syncStats.colorUpdated++;
        }

        if (syncStats.colorUpdated > 0) {
          console.log(`[Activities] Updated color for ${syncStats.colorUpdated} events (all) of activity ${activityId}`);
        }
      } catch (error) {
        console.error(`[Activities] Error updating color for activity ${activityId}:`, error);
      }
    }

    // 2. НАЗВАНИЕ и ЛОКАЦИЯ: Обновляем только будущие события с проверкой локальных изменений
    const needsTitleOrLocationSync = nameChanged || locationChanged;
    
    if (needsTitleOrLocationSync) {
      try {
        const now = new Date();
        
        // Получаем только будущие запланированные события
        const futureEvents = await db
          .select({ 
            id: events.id, 
            title: events.title,
            locationId: events.locationId,
          })
          .from(events)
          .where(
            and(
              eq(events.activityId, activityId),
              gt(events.startTime, now),
              eq(events.status, "scheduled")
            )
          );

        // Обновляем каждое событие, проверяя локальные изменения
        for (const event of futureEvents) {
          const eventUpdates: any = {};
          
          // Синхронизация названия (title)
          // Обновляем только если title события равен СТАРОМУ названию Activity
          if (nameChanged && validatedData.name && event.title === oldName) {
            eventUpdates.title = validatedData.name;
            syncStats.titleUpdated++;
          }
          
          // Синхронизация локации (locationId)
          // Обновляем только если locationId события равен СТАРОЙ локации Activity
          if (locationChanged && validatedData.defaultLocationId && event.locationId === oldLocationId) {
            eventUpdates.locationId = validatedData.defaultLocationId;
            syncStats.locationUpdated++;
          }
          
          // Применяем обновления, если есть что обновлять
          if (Object.keys(eventUpdates).length > 0) {
            await db
              .update(events)
              .set(eventUpdates)
              .where(eq(events.id, event.id));
          }
        }

        if (syncStats.titleUpdated > 0 || syncStats.locationUpdated > 0) {
          console.log(`[Activities] Synced future events for activity ${activityId}: title=${syncStats.titleUpdated}, location=${syncStats.locationUpdated}`);
        }
      } catch (error) {
        console.error(`[Activities] Error syncing events for activity ${activityId}:`, error);
      }
    }

    // Если расписание изменилось и есть новое расписание, обновляем события
    if (scheduleChanged && newScheduleConfig?.rrule) {
      try {
        // Находим будущие события этой активности
        const now = new Date();
        const futureEvents = await db
          .select({ id: events.id })
          .from(events)
          .where(
            and(
              eq(events.activityId, activityId),
              gt(events.startTime, now)
            )
          );

        // Удаляем будущие события без платежей, с платежами помечаем как canceled
        // Прошедшие события не трогаем (остаются как есть)
        let deletedCount = 0;
        let canceledCount = 0;
        
        for (const event of futureEvents) {
          const [pay] = await db
            .select({ count: count() })
            .from(payments)
            .where(eq(payments.eventId, event.id));

          // Если нет платежей - удаляем событие и его attendance
          if ((pay?.count ?? 0) === 0) {
            // Удаляем все записи посещаемости для этого события
            await db.delete(attendance).where(eq(attendance.eventId, event.id));
            await db.delete(events).where(eq(events.id, event.id));
            deletedCount++;
          } else {
            // Если есть платежи, помечаем как canceled (не удаляем)
            await db.update(events).set({ status: "canceled" }).where(eq(events.id, event.id));
            canceledCount++;
          }
        }

        // Генерируем новые события по новому расписанию
        const horizonDate = new Date();
        horizonDate.setDate(horizonDate.getDate() + 30);
        const generatedCount = await generateEventsForActivity(activityId, horizonDate);
        
        // Синхронизируем attendance и eventStaff для всех будущих событий
        // Это обновит состав участников и сотрудников согласно текущему состоянию activity
        syncAttendanceForActivityEvents(activityId).catch(error => {
          console.error(`[Activities] Failed to sync attendance for activity ${activityId} after schedule change:`, error);
        });
        
        console.log(`[Activities] Updated schedule for activity ${activityId}: deleted ${deletedCount} future events, canceled ${canceledCount} events with payments, generated ${generatedCount} new events`);
        
        // Возвращаем информацию о генерации событий
        const response: any = { ...updatedActivity };
        response.eventsGenerated = generatedCount;
        response.eventsDeleted = deletedCount;
        response.eventsCanceled = canceledCount;
        
        // Добавляем статистику синхронизации параметров
        const totalSynced = syncStats.titleUpdated + syncStats.locationUpdated + syncStats.colorUpdated;
        if (totalSynced > 0) {
          response.eventsSynced = {
            title: syncStats.titleUpdated,
            location: syncStats.locationUpdated,
            color: syncStats.colorUpdated,
          };
        }
        
        // Предупреждение, если события не сгенерированы (не должно происходить, так как локация обязательна)
        if (generatedCount === 0 && !updatedActivity.defaultLocationId) {
          response.warning = "Секция обновлена, но события не сгенерированы: не указана локация по умолчанию";
        }
        
        console.log(`[Activities] PATCH /api/activities/${activityId} - Response:`, JSON.stringify(response, null, 2));
        return c.json(response);
      } catch (error) {
        console.error(`[Activities] Error updating events for activity ${activityId}:`, error);
        // Не прерываем обновление активности, только логируем ошибку
        const response: any = { ...updatedActivity };
        response.warning = `Ошибка при генерации событий: ${error instanceof Error ? error.message : "Неизвестная ошибка"}`;
        console.log(`[Activities] PATCH /api/activities/${activityId} - Response (with warning):`, JSON.stringify(response, null, 2));
        return c.json(response);
      }
    }

    // Если были синхронизированы события (без изменения расписания), возвращаем информацию
    const totalSynced = syncStats.titleUpdated + syncStats.locationUpdated + syncStats.colorUpdated;
    if (totalSynced > 0) {
      const response: any = { ...updatedActivity };
      response.eventsSynced = {
        title: syncStats.titleUpdated,
        location: syncStats.locationUpdated,
        color: syncStats.colorUpdated,
      };
      console.log(`[Activities] PATCH /api/activities/${activityId} - Response:`, JSON.stringify(response, null, 2));
      return c.json(response);
    }

    console.log(`[Activities] PATCH /api/activities/${activityId} - Response:`, JSON.stringify(updatedActivity, null, 2));
    return c.json(updatedActivity);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error("[Activities] Ошибка валидации:", error.errors);
      return c.json({ error: "Ошибка валидации", details: error.errors }, 400);
    }
    console.error("Error updating activity:", error);
    return c.json({ error: "Не удалось обновить активность" }, 500);
  }
}

/**
 * DELETE /api/activities/:id
 * Удаление активности (с проверкой зависимостей)
 */
export async function deleteActivityHandler(c: Context) {
  try {
    const activityId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessActivity(memberId, activityId, "delete");
    if (!hasAccess) return c.json({ error: "Нет прав на удаление этой активности" }, 403);

    // 1. Pre-check: Проверка на наличие "Священных данных"
    // Блокируем удаление только при наличии:
    //   a) Платежей, связанных с событиями этой тренировки
    //   b) Записей посещаемости со статусом != "booked" (т.е. реально отмеченных)

    const [paymentStats] = await db
      .select({ count: count() })
      .from(payments)
      .innerJoin(events, eq(payments.eventId, events.id))
      .where(eq(events.activityId, activityId));

    const totalPayments = paymentStats?.count ?? 0;

    // Проверяем наличие "реальных" записей посещаемости (status != 'booked')
    const [realAttendanceStats] = await db
      .select({ count: count() })
      .from(attendance)
      .innerJoin(events, eq(attendance.eventId, events.id))
      .where(
        and(
          eq(events.activityId, activityId),
          ne(attendance.status, "booked")
        )
      );

    const totalRealAttendance = realAttendanceStats?.count ?? 0;

    // Если есть платежи или реально отмеченная посещаемость, предлагаем архивацию
    if (totalPayments > 0 || totalRealAttendance > 0) {
      return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: `Невозможно удалить тренировку. Найдено ${totalPayments} платежей и ${totalRealAttendance} записей посещаемости. Удаление приведет к потере данных. Рекомендуется архивировать.`,
        details: {
          paymentsCount: totalPayments,
          realAttendanceCount: totalRealAttendance,
        }
      }, 409);
    }

    // 2. Удаляем все события этой тренировки (прошлые и будущие)
    const allActivityEvents = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.activityId, activityId));

    let deletedEventsCount = 0;
    let blockedEventsCount = 0;

    for (const event of allActivityEvents) {
      // Повторная проверка на уровне события: платежи
      const [pay] = await db
        .select({ count: count() })
        .from(payments)
        .where(eq(payments.eventId, event.id));

      // Повторная проверка: реальная посещаемость (status != 'booked')
      const [realAtt] = await db
        .select({ count: count() })
        .from(attendance)
        .where(
          and(
            eq(attendance.eventId, event.id),
            ne(attendance.status, "booked")
          )
        );

      if ((pay?.count ?? 0) === 0 && (realAtt?.count ?? 0) === 0) {
        // Удаляем записи посещаемости (только booked остались) и само событие
        await db.delete(attendance).where(eq(attendance.eventId, event.id));
        await db.delete(events).where(eq(events.id, event.id));
        deletedEventsCount++;
      } else {
        blockedEventsCount++;
        console.warn(`[Activities] Event ${event.id} has payments or real attendance, skipping deletion`);
      }
    }

    // Если остались события, которые невозможно удалить — блокируем удаление активности
    if (blockedEventsCount > 0) {
      return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: `Невозможно удалить тренировку. ${blockedEventsCount} событий имеют платежи или отмеченную посещаемость. Рекомендуется архивировать.`,
        details: {
          paymentsCount: totalPayments,
          realAttendanceCount: totalRealAttendance,
          blockedEventsCount,
        }
      }, 409);
    }

    console.log(`[Activities] Deleted ${deletedEventsCount} events before deleting activity ${activityId}`);

    // Теперь можно безопасно удалить активность (все связанные события уже удалены)
    const [deletedActivity] = await db
      .delete(activities)
      .where(eq(activities.id, activityId))
      .returning();

    if (!deletedActivity) return c.json({ error: "Активность не найдена" }, 404);

    return c.json({ success: true, message: "Активность полностью удалена" });
  } catch (error) {
    console.error("Error deleting activity:", error);
    // Ловим ошибку FK constraint на всякий случай
    if (error instanceof Error && (error as any).code === '23503') {
       return c.json({ 
        error: "DEPENDENCY_EXISTS_SUGGEST_ARCHIVE", 
        message: "Обнаружены связанные данные. Рекомендуется архивировать." 
      }, 409);
    }
    return c.json({ error: "Не удалось удалить активность" }, 500);
  }
}

/**
 * POST /api/activities/:id/archive
 * Архивация активности
 */
export async function archiveActivityHandler(c: Context) {
  try {
    const activityId = c.req.param("id");
    const memberId = c.get("memberId");

    if (!memberId) return c.json({ error: "Не авторизован" }, 401);

    const hasAccess = await canAccessActivity(memberId, activityId, "edit");
    if (!hasAccess) return c.json({ error: "Нет прав на архивацию" }, 403);

    // 1. Архивируем активность
    const [archivedActivity] = await db
      .update(activities)
      .set({ 
        isArchived: true,
        archivedAt: new Date(),
      })
      .where(eq(activities.id, activityId))
      .returning();

    if (!archivedActivity) return c.json({ error: "Активность не найдена" }, 404);

    // 2. Очистка будущего: Найти будущие события без участников и удалить/отменить их
    const futureEvents = await db
      .select({ id: events.id })
      .from(events)
      .where(
        and(
          eq(events.activityId, activityId),
          gt(events.startTime, new Date())
        )
      );

    const eventIds = futureEvents.map(e => e.id);
    
    // Для каждого будущего события проверяем, чисто ли оно, и если да - удаляем
    // Это упрощенная логика, в идеале можно одним запросом, но так надежнее для начала
    let deletedEventsCount = 0;
    
    for (const id of eventIds) {
      const [att] = await db.select({ count: count() }).from(attendance).where(eq(attendance.eventId, id));
      const [pay] = await db.select({ count: count() }).from(payments).where(eq(payments.eventId, id));
      
      if ((att?.count ?? 0) === 0 && (pay?.count ?? 0) === 0) {
        await db.delete(events).where(eq(events.id, id));
        deletedEventsCount++;
      } else {
        // Если есть записи, можно пометить как canceled
        await db.update(events).set({ status: "canceled" }).where(eq(events.id, id));
      }
    }

    return c.json({ 
      success: true, 
      message: "Активность архивирована", 
      details: { deletedEvents: deletedEventsCount } 
    });
  } catch (error) {
    console.error("Error archiving activity:", error);
    return c.json({ error: "Не удалось архивировать активность" }, 500);
  }
}
