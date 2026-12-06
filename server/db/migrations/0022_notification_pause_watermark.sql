ALTER TABLE "notification_scheduler_state"
	ADD COLUMN "paused_at" timestamp with time zone,
	ADD COLUMN "resumed_at" timestamp with time zone;
