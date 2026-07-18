-- Payments via SBP: provider fields, QR/link storage, student binding, due dates

-- Extend payment_category enum for packages
DO $$ BEGIN
  ALTER TYPE "public"."payment_category" ADD VALUE IF NOT EXISTS 'package_sale';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

-- ===== transactions =====
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "provider" varchar(50);--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "pay_url" varchar(1024);--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "qr_text" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "provider_data" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "expires_at" timestamptz;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();--> statement-breakpoint

-- ===== payments =====
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "student_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "due_at" timestamptz;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "paid_at" timestamptz;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "payments" ADD CONSTRAINT "payments_student_id_organization_members_id_fk"
    FOREIGN KEY ("student_id") REFERENCES "public"."organization_members"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

-- Helpful indexes for filters
CREATE INDEX IF NOT EXISTS "payments_org_created_at_idx" ON "payments" ("organization_id", "created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_org_status_idx" ON "payments" ("organization_id", "status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_org_category_idx" ON "payments" ("organization_id", "category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_student_idx" ON "payments" ("student_id");--> statement-breakpoint







