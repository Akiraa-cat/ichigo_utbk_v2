CREATE TABLE "reminder_logs" (
	"reminder_log_id" text PRIMARY KEY NOT NULL,
	"reminder_key" text,
	"reminder_type" text,
	"scheduled_for" timestamp with time zone,
	"chat_id" text,
	"status" text,
	"attempt_count" integer,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity_types" ALTER COLUMN "is_active" SET DATA TYPE boolean USING CASE
	WHEN "is_active" IS NULL OR btrim("is_active") = '' THEN NULL
	ELSE "is_active"::boolean
END;--> statement-breakpoint
CREATE INDEX "reminder_logs_reminder_key_idx" ON "reminder_logs" USING btree ("reminder_key");--> statement-breakpoint
CREATE INDEX "reminder_logs_scheduled_for_idx" ON "reminder_logs" USING btree ("scheduled_for");--> statement-breakpoint
CREATE INDEX "reminder_logs_status_idx" ON "reminder_logs" USING btree ("status");