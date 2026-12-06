CREATE TABLE "notification_jobs" (
	"job_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"notification_type" text NOT NULL,
	"related_entity_id" text,
	"scheduled_for" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"reminder_sequence" integer NOT NULL,
	"delivery_status" text DEFAULT 'pending' NOT NULL,
	"idempotency_key" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"destination_url" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error_code" text,
	"last_error" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "notification_jobs_sequence_chk" CHECK ("notification_jobs"."reminder_sequence" in (1, 2)),
	CONSTRAINT "notification_jobs_status_chk" CHECK ("notification_jobs"."delivery_status" in ('pending', 'accepted', 'failed', 'cancelled', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"global_enabled" boolean DEFAULT false NOT NULL,
	"fundamental_enabled" boolean DEFAULT true NOT NULL,
	"schedule_enabled" boolean DEFAULT true NOT NULL,
	"first_reminder_time" time DEFAULT '08:00' NOT NULL,
	"second_reminder_time" time DEFAULT '18:00' NOT NULL,
	"timezone" text DEFAULT 'Asia/Jakarta' NOT NULL,
	"active_days" jsonb DEFAULT '[1,2,3,4,5,6,7]'::jsonb NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "notification_preferences_timezone_chk" CHECK ("notification_preferences"."timezone" = 'Asia/Jakarta' or "notification_preferences"."timezone" <> '')
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"subscription_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth_key" text NOT NULL,
	"user_agent" text,
	"device_name" text,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "details" text;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "scheduled_time" time;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "status" text DEFAULT 'scheduled' NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_jobs" ADD CONSTRAINT "notification_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_jobs_idempotency_uq" ON "notification_jobs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "notification_jobs_user_type_idx" ON "notification_jobs" USING btree ("user_id","notification_type");--> statement-breakpoint
CREATE INDEX "notification_jobs_scheduled_status_idx" ON "notification_jobs" USING btree ("scheduled_for","delivery_status");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscriptions_endpoint_uq" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD CONSTRAINT "schedule_entries_status_chk" CHECK ("schedule_entries"."status" in ('scheduled', 'completed', 'cancelled'));