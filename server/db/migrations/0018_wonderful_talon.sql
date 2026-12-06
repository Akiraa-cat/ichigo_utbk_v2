CREATE TABLE "fundamental_streak_daily_records" (
	"user_id" text NOT NULL,
	"record_date" date NOT NULL,
	"status" text NOT NULL,
	"result_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fundamental_streak_daily_records_pk" PRIMARY KEY("user_id","record_date"),
	CONSTRAINT "fundamental_streak_daily_records_status_chk" CHECK ("fundamental_streak_daily_records"."status" in ('completed', 'frozen', 'missed'))
);
--> statement-breakpoint
CREATE TABLE "fundamental_streak_monthly_quotas" (
	"user_id" text NOT NULL,
	"year_month" text NOT NULL,
	"freeze_used" integer DEFAULT 0 NOT NULL,
	"restore_used" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fundamental_streak_monthly_quotas_pk" PRIMARY KEY("user_id","year_month"),
	CONSTRAINT "fundamental_streak_monthly_quotas_month_chk" CHECK ("fundamental_streak_monthly_quotas"."year_month" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "fundamental_streak_monthly_quotas_freeze_chk" CHECK ("fundamental_streak_monthly_quotas"."freeze_used" between 0 and 5),
	CONSTRAINT "fundamental_streak_monthly_quotas_restore_chk" CHECK ("fundamental_streak_monthly_quotas"."restore_used" between 0 and 2)
);
--> statement-breakpoint
CREATE TABLE "fundamental_streak_states" (
	"user_id" text PRIMARY KEY NOT NULL,
	"current_streak" integer DEFAULT 0 NOT NULL,
	"longest_streak" integer DEFAULT 0 NOT NULL,
	"last_completed_date" date,
	"status" text DEFAULT 'inactive' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fundamental_streak_states_current_chk" CHECK ("fundamental_streak_states"."current_streak" >= 0),
	CONSTRAINT "fundamental_streak_states_longest_chk" CHECK ("fundamental_streak_states"."longest_streak" >= "fundamental_streak_states"."current_streak"),
	CONSTRAINT "fundamental_streak_states_status_chk" CHECK ("fundamental_streak_states"."status" in ('active', 'frozen', 'inactive'))
);
--> statement-breakpoint
CREATE TABLE "fundamental_streak_transactions" (
	"transaction_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"transaction_type" text NOT NULL,
	"related_date" date NOT NULL,
	"year_month" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fundamental_streak_transactions_type_chk" CHECK ("fundamental_streak_transactions"."transaction_type" in ('freeze_used', 'restore_used', 'monthly_reset'))
);
--> statement-breakpoint
ALTER TABLE "fundamental_streak_daily_records" ADD CONSTRAINT "fundamental_streak_daily_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_streak_daily_records" ADD CONSTRAINT "fundamental_streak_daily_records_result_id_fundamental_daily_results_result_id_fk" FOREIGN KEY ("result_id") REFERENCES "public"."fundamental_daily_results"("result_id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_streak_monthly_quotas" ADD CONSTRAINT "fundamental_streak_monthly_quotas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_streak_states" ADD CONSTRAINT "fundamental_streak_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_streak_transactions" ADD CONSTRAINT "fundamental_streak_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "fundamental_streak_daily_records_user_status_idx" ON "fundamental_streak_daily_records" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "fundamental_streak_transactions_user_type_date_uq" ON "fundamental_streak_transactions" USING btree ("user_id","transaction_type","related_date");--> statement-breakpoint
CREATE INDEX "fundamental_streak_transactions_user_created_idx" ON "fundamental_streak_transactions" USING btree ("user_id","created_at");--> statement-breakpoint
INSERT INTO "fundamental_streak_daily_records" ("user_id", "record_date", "status", "result_id")
SELECT results."user_id", packages."package_date", 'completed', results."result_id"
FROM "fundamental_daily_results" AS results
INNER JOIN "fundamental_question_packages" AS packages
	ON packages."package_id" = results."package_id"
WHERE results."unanswered_count" = 0
ON CONFLICT ("user_id", "record_date") DO NOTHING;