CREATE TABLE "notification_scheduler_state" (
	"state_key" text PRIMARY KEY NOT NULL,
	"cursor_user_id" text,
	"lease_token" text,
	"lease_expires_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "notification_scheduler_state" ("state_key") VALUES ('scheduler');
