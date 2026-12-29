ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "time_zone" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "locale" text;