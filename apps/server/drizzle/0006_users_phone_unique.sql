-- Перед добавлением UNIQUE на users.phone обнуляем дубликаты:
-- для каждого повторяющегося телефона оставляем его у одной записи (с минимальным id), у остальных — NULL.
UPDATE "users" u1
SET phone = NULL
FROM (
  SELECT id, phone,
    ROW_NUMBER() OVER (PARTITION BY TRIM(phone) ORDER BY id) AS rn
  FROM "users"
  WHERE phone IS NOT NULL AND TRIM(phone) <> ''
) sub
WHERE u1.id = sub.id AND sub.rn > 1;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_phone_unique" UNIQUE("phone");
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
