CREATE TABLE "auth_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "account_id" text NOT NULL,
  "provider_id" text NOT NULL,
  "access_token" text,
  "refresh_token" text,
  "id_token" text,
  "access_token_expires_at" timestamp with time zone,
  "refresh_token_expires_at" timestamp with time zone,
  "scope" text,
  "password" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "auth_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "token" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "ip_address" text,
  "user_agent" text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  CONSTRAINT "auth_sessions_token_unique" UNIQUE("token")
);--> statement-breakpoint
CREATE TABLE "auth_verifications" (
  "id" text PRIMARY KEY NOT NULL,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "users" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL,
  "email_verified" boolean DEFAULT false NOT NULL,
  "image" text,
  "username" text,
  "display_username" text,
  "onboarding_completed" boolean DEFAULT false NOT NULL,
  "must_change_password" boolean DEFAULT false NOT NULL,
  "full_name" text,
  "learning_goal" text,
  "school_name" text,
  "education_level" text,
  "graduation_year" integer,
  "target_university" text,
  "target_major" text,
  "second_target_university" text,
  "second_target_major" text,
  "target_score" integer,
  "target_subtests" text,
  "reminder_preference" text,
  "utbk_date" date DEFAULT '2027-04-23' NOT NULL,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  CONSTRAINT "users_email_unique" UNIQUE("email"),
  CONSTRAINT "users_username_unique" UNIQUE("username")
);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "tryout_scores" ADD COLUMN "user_id" text;--> statement-breakpoint
INSERT INTO "users" ("id","name","email","email_verified","username","display_username","onboarding_completed","must_change_password","utbk_date","created_at","updated_at")
SELECT 'akiraatsuuu','Akiraatsuuu','galangjago94@gmail.com',true,'akiraatsuuu','Akiraatsuuu',true,true,'2027-04-23',now(),now()
WHERE NOT EXISTS (SELECT 1 FROM "users" WHERE lower("username")='akiraatsuuu' OR lower("email")='galangjago94@gmail.com');--> statement-breakpoint
UPDATE "settings" SET "user_id"=(SELECT "id" FROM "users" WHERE lower("email")='galangjago94@gmail.com' LIMIT 1) WHERE "user_id" IS NULL;--> statement-breakpoint
UPDATE "applications" SET "user_id"=(SELECT "id" FROM "users" WHERE lower("email")='galangjago94@gmail.com' LIMIT 1) WHERE "user_id" IS NULL;--> statement-breakpoint
UPDATE "notes" SET "user_id"=(SELECT "id" FROM "users" WHERE lower("email")='galangjago94@gmail.com' LIMIT 1) WHERE "user_id" IS NULL;--> statement-breakpoint
UPDATE "schedule_entries" SET "user_id"=(SELECT "id" FROM "users" WHERE lower("email")='galangjago94@gmail.com' LIMIT 1) WHERE "user_id" IS NULL;--> statement-breakpoint
UPDATE "study_sessions" SET "user_id"=(SELECT "id" FROM "users" WHERE lower("email")='galangjago94@gmail.com' LIMIT 1) WHERE "user_id" IS NULL;--> statement-breakpoint
UPDATE "tryout_scores" SET "user_id"=(SELECT "id" FROM "users" WHERE lower("email")='galangjago94@gmail.com' LIMIT 1) WHERE "user_id" IS NULL;--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_entries" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "study_sessions" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tryout_scores" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_accounts" ADD CONSTRAINT "auth_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD CONSTRAINT "schedule_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tryout_scores" ADD CONSTRAINT "tryout_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "settings" DROP CONSTRAINT "settings_pkey";--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_key_pk" PRIMARY KEY("user_id","setting_key");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_accounts_provider_account_uq" ON "auth_accounts" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "auth_accounts_user_id_idx" ON "auth_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_verifications_identifier_idx" ON "auth_verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "applications_user_id_idx" ON "applications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "notes_user_id_idx" ON "notes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "schedule_entries_user_id_idx" ON "schedule_entries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "settings_user_id_idx" ON "settings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "study_sessions_user_id_idx" ON "study_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tryout_scores_user_id_idx" ON "tryout_scores" USING btree ("user_id");
