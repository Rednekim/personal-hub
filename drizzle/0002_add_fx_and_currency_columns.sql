ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "default_currency" text DEFAULT 'EUR' NOT NULL;--> statement-breakpoint
ALTER TABLE "expense" ALTER COLUMN "currency" SET DEFAULT 'EUR';--> statement-breakpoint
ALTER TABLE "expense" ADD COLUMN IF NOT EXISTS "converted_amount_cents" integer;--> statement-breakpoint
ALTER TABLE "expense" ADD COLUMN IF NOT EXISTS "converted_currency" text;--> statement-breakpoint
ALTER TABLE "expense" ADD COLUMN IF NOT EXISTS "fx_rate" text;--> statement-breakpoint
ALTER TABLE "expense" ADD COLUMN IF NOT EXISTS "fx_rate_date" text;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exchange_rate" (
	"id" text PRIMARY KEY NOT NULL,
	"rate_date" text NOT NULL,
	"effective_date" text NOT NULL,
	"base_currency" text NOT NULL,
	"quote_currency" text NOT NULL,
	"rate" text NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "exchange_rate_date_pair_uidx" ON "exchange_rate" USING btree ("rate_date","base_currency","quote_currency");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exchange_rate_pair_date_idx" ON "exchange_rate" USING btree ("base_currency","quote_currency","rate_date");
