import * as cron from "node-cron";
import { generateEventsForAllActivities } from "./event-generator.js";
import { getDb } from "../db/index.js";
import { events } from "@shared/schema";
import { eq, and, inArray, lt } from "drizzle-orm";

/**
 * Получение дефолтной таймзоны для планировщика
 * Используется только для запуска cron задачи, внутри функций используется таймзона из настроек организации
 */
function getDefaultTimezone(): string {
  return process.env.SCHEDULER_TIMEZONE || "UTC";
}

/**
 * Задача для поддержания буфера расписания (Rolling Window)
 * Запускается раз в сутки (ночью) и генерирует события на 30 дней вперед
 * 
 * Примечание: Задача запускается в дефолтной таймзоне (UTC или из env),
 * но внутри generateEventsForAllActivities используется таймзона каждой организации
 * из её настроек (settings.timezone).
 */
export function startScheduleMaintenance() {
  const defaultTimezone = getDefaultTimezone();
  
  // Запускаем задачу каждый день в 2:00 ночи (в дефолтной таймзоне)
  // Внутри функции генерации событий используется таймзона из настроек организации
  cron.schedule("0 2 * * *", async () => {
    try {
      console.log(`[Scheduler] Starting schedule maintenance (rolling window) at ${new Date().toISOString()}...`);
      
      const horizonDate = new Date();
      horizonDate.setDate(horizonDate.getDate() + 30);
      
      const generatedCount = await generateEventsForAllActivities(horizonDate);
      
      console.log(`[Scheduler] Schedule maintenance completed. Generated ${generatedCount} events.`);
    } catch (error) {
      console.error("[Scheduler] Error during schedule maintenance:", error);
    }
  }, {
    scheduled: true,
    timezone: defaultTimezone,
  });

  console.log(`[Scheduler] Schedule maintenance task registered (runs daily at 2:00 AM ${defaultTimezone})`);
}

/**
 * Задача для автоматического обновления статусов прошедших событий
 * Запускается каждый час и обновляет статусы событий, которые уже прошли
 * 
 * Примечание: Использует UTC для сравнения времени, так как события хранятся в UTC в БД
 */
export function startEventStatusUpdater() {
  const defaultTimezone = getDefaultTimezone();
  
  // Запускаем задачу каждый час
  cron.schedule("0 * * * *", async () => {
    try {
      console.log(`[Scheduler] Starting event status update at ${new Date().toISOString()}...`);
      
      const db = getDb();
      const now = new Date();

      // Находим все события со статусом "scheduled", которые уже прошли
      // Сравнение происходит в UTC, так как события хранятся в UTC в БД
      const pastEvents = await db
        .select({ id: events.id })
        .from(events)
        .where(
          and(
            eq(events.status, "scheduled"),
            lt(events.endTime, now)
          )
        );

      if (pastEvents.length > 0) {
        const eventIds = pastEvents.map(e => e.id);
        
        // Обновляем статус на "completed"
        await db
          .update(events)
          .set({ status: "completed" })
          .where(
            and(
              inArray(events.id, eventIds),
              eq(events.status, "scheduled")
            )
          );

        console.log(`[Scheduler] Updated ${pastEvents.length} events to "completed" status.`);
      } else {
        console.log("[Scheduler] No events to update.");
      }
    } catch (error) {
      console.error("[Scheduler] Error during event status update:", error);
    }
  }, {
    scheduled: true,
    timezone: defaultTimezone,
  });

  console.log(`[Scheduler] Event status updater task registered (runs hourly, timezone: ${defaultTimezone})`);
}

/**
 * Запустить немедленную генерацию событий (для тестирования или ручного запуска)
 */
export async function runScheduleMaintenanceNow(): Promise<number> {
  console.log("[Scheduler] Running schedule maintenance immediately...");
  
  const horizonDate = new Date();
  horizonDate.setDate(horizonDate.getDate() + 30);
  
  const generatedCount = await generateEventsForAllActivities(horizonDate);
  
  console.log(`[Scheduler] Immediate maintenance completed. Generated ${generatedCount} events.`);
  
  return generatedCount;
}
