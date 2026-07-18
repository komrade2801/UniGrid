import { getDb } from "../db/index.js";

const db = getDb();
import { memberLocations } from "@shared/schema";
import { eq, and } from "drizzle-orm";

/**
 * Убедиться, что у пользователя есть доступ к локации
 * Если доступа нет - автоматически добавить
 */
export async function ensureLocationAccess(
  memberId: string,
  locationId: string
): Promise<void> {
  // Проверяем, есть ли уже доступ
  const [existing] = await db
    .select()
    .from(memberLocations)
    .where(
      and(
        eq(memberLocations.locationId, locationId),
        eq(memberLocations.memberId, memberId)
      )
    )
    .limit(1);

  // Если доступа нет, добавляем
  if (!existing) {
    await db.insert(memberLocations).values({
      locationId,
      memberId,
    });
  }
}

