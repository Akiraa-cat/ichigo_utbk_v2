CREATE TABLE "fundamental_daily_results" (
	"result_id" text PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"user_id" text NOT NULL,
	"package_id" text NOT NULL,
	"total_questions" integer NOT NULL,
	"correct_count" integer NOT NULL,
	"incorrect_count" integer NOT NULL,
	"unanswered_count" integer NOT NULL,
	"accuracy" real NOT NULL,
	"duration_seconds" integer NOT NULL,
	"mode" text NOT NULL,
	"completion_status" text NOT NULL,
	"answer_details" jsonb NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fundamental_daily_results_session_id_unique" UNIQUE("session_id"),
	CONSTRAINT "fundamental_daily_results_total_chk" CHECK ("fundamental_daily_results"."total_questions" = 50),
	CONSTRAINT "fundamental_daily_results_counts_chk" CHECK (
    "fundamental_daily_results"."correct_count" >= 0 and "fundamental_daily_results"."incorrect_count" >= 0 and "fundamental_daily_results"."unanswered_count" >= 0
    and "fundamental_daily_results"."correct_count" + "fundamental_daily_results"."incorrect_count" + "fundamental_daily_results"."unanswered_count" = "fundamental_daily_results"."total_questions"
  ),
	CONSTRAINT "fundamental_daily_results_accuracy_chk" CHECK ("fundamental_daily_results"."accuracy" between 0 and 100),
	CONSTRAINT "fundamental_daily_results_duration_chk" CHECK ("fundamental_daily_results"."duration_seconds" >= 0),
	CONSTRAINT "fundamental_daily_results_mode_chk" CHECK ("fundamental_daily_results"."mode" in ('flexible', 'challenge')),
	CONSTRAINT "fundamental_daily_results_status_chk" CHECK ("fundamental_daily_results"."completion_status" in ('completed', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "fundamental_daily_sessions" (
	"session_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"package_id" text NOT NULL,
	"session_date" date NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"deadline_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"duration_seconds" integer,
	"timer_duration_minutes" integer,
	CONSTRAINT "fundamental_daily_sessions_mode_chk" CHECK ("fundamental_daily_sessions"."mode" in ('flexible', 'challenge')),
	CONSTRAINT "fundamental_daily_sessions_status_chk" CHECK ("fundamental_daily_sessions"."status" in ('in_progress', 'paused', 'completed', 'abandoned', 'expired')),
	CONSTRAINT "fundamental_daily_sessions_timer_chk" CHECK (
    ("fundamental_daily_sessions"."mode" = 'flexible' and "fundamental_daily_sessions"."timer_duration_minutes" is null and "fundamental_daily_sessions"."deadline_at" is null)
    or ("fundamental_daily_sessions"."mode" = 'challenge' and "fundamental_daily_sessions"."timer_duration_minutes" between 5 and 60 and "fundamental_daily_sessions"."timer_duration_minutes" % 5 = 0 and "fundamental_daily_sessions"."deadline_at" is not null)
  ),
	CONSTRAINT "fundamental_daily_sessions_duration_chk" CHECK ("fundamental_daily_sessions"."duration_seconds" is null or "fundamental_daily_sessions"."duration_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "fundamental_question_packages" (
	"package_id" text PRIMARY KEY NOT NULL,
	"package_date" date NOT NULL,
	"generator_version" integer NOT NULL,
	"questions" jsonb NOT NULL,
	"created_at" timestamp with time zone,
	CONSTRAINT "fundamental_question_packages_package_date_unique" UNIQUE("package_date"),
	CONSTRAINT "fundamental_question_packages_version_chk" CHECK ("fundamental_question_packages"."generator_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "fundamental_daily_results" ADD CONSTRAINT "fundamental_daily_results_session_id_fundamental_daily_sessions_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."fundamental_daily_sessions"("session_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_daily_results" ADD CONSTRAINT "fundamental_daily_results_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_daily_results" ADD CONSTRAINT "fundamental_daily_results_package_id_fundamental_question_packages_package_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."fundamental_question_packages"("package_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_daily_sessions" ADD CONSTRAINT "fundamental_daily_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "fundamental_daily_sessions" ADD CONSTRAINT "fundamental_daily_sessions_package_id_fundamental_question_packages_package_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."fundamental_question_packages"("package_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "fundamental_daily_results_user_submitted_idx" ON "fundamental_daily_results" USING btree ("user_id","submitted_at");--> statement-breakpoint
CREATE INDEX "fundamental_daily_results_user_package_idx" ON "fundamental_daily_results" USING btree ("user_id","package_id");--> statement-breakpoint
CREATE INDEX "fundamental_daily_sessions_user_date_idx" ON "fundamental_daily_sessions" USING btree ("user_id","session_date");--> statement-breakpoint
CREATE INDEX "fundamental_daily_sessions_package_idx" ON "fundamental_daily_sessions" USING btree ("package_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fundamental_daily_sessions_active_flexible_uq" ON "fundamental_daily_sessions" USING btree ("user_id","package_id") WHERE "fundamental_daily_sessions"."mode" = 'flexible' and "fundamental_daily_sessions"."status" in ('in_progress', 'paused');--> statement-breakpoint
CREATE INDEX "fundamental_question_packages_date_idx" ON "fundamental_question_packages" USING btree ("package_date");