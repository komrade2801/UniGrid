-- Extend notification_channel enum for MAX
DO $$ BEGIN
  ALTER TYPE "public"."notification_channel" ADD VALUE IF NOT EXISTS 'max';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "max_link_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"expires_at" timestamptz NOT NULL,
	"used_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "max_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"user_id" uuid NOT NULL,
	"max_user_id" varchar(32) NOT NULL,
	"chat_id" varchar(32) NOT NULL,
	"username" varchar(255),
	"name" varchar(255),
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"revoked_at" timestamptz
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "max_link_tokens" ADD CONSTRAINT "max_link_tokens_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "max_link_tokens" ADD CONSTRAINT "max_link_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "max_links" ADD CONSTRAINT "max_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "max_links" ADD CONSTRAINT "max_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "max_links_user_org_unique" ON "max_links" ("user_id", "organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "max_links_max_user_id_unique" ON "max_links" ("max_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "max_links_chat_id_unique" ON "max_links" ("chat_id");--> statement-breakpoint


