CREATE TYPE "public"."in_app_notification_type" AS ENUM('manual', 'class_reminder_60m', 'absence_marked', 'payment_received', 'attendance_illness', 'attendance_late');--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "in_app_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "public"."in_app_notification_type" NOT NULL,
	"title" varchar(255) NOT NULL,
	"message" text NOT NULL,
	"action_url" varchar(1024),
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"read_at" timestamptz
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "in_app_notifications_user_created_idx" ON "in_app_notifications" ("user_id", "created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "in_app_notifications_user_unread_idx" ON "in_app_notifications" ("user_id") WHERE "read_at" IS NULL;--> statement-breakpoint
