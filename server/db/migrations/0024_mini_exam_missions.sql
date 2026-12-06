CREATE TABLE "mini_exam_answers" (
	"answer_id" text PRIMARY KEY NOT NULL,
	"attempt_id" text NOT NULL,
	"question_id" text NOT NULL,
	"selected_option" text NOT NULL,
	"is_correct" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mini_exam_answers_option_chk" CHECK ("mini_exam_answers"."selected_option" in ('A', 'B', 'C', 'D', 'E'))
);
--> statement-breakpoint
CREATE TABLE "mini_exam_attempts" (
	"attempt_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"mission_id" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"duration_seconds" integer,
	"score" real,
	"correct_count" integer,
	"incorrect_count" integer,
	"accuracy" real,
	CONSTRAINT "mini_exam_attempts_status_chk" CHECK ("mini_exam_attempts"."status" in ('in_progress', 'completed')),
	CONSTRAINT "mini_exam_attempts_result_chk" CHECK (
    ("mini_exam_attempts"."status" = 'in_progress' and "mini_exam_attempts"."submitted_at" is null and "mini_exam_attempts"."score" is null)
    or ("mini_exam_attempts"."status" = 'completed' and "mini_exam_attempts"."submitted_at" is not null and "mini_exam_attempts"."duration_seconds" >= 0
      and "mini_exam_attempts"."score" between 0 and 100 and "mini_exam_attempts"."correct_count" >= 0 and "mini_exam_attempts"."incorrect_count" >= 0
      and "mini_exam_attempts"."accuracy" between 0 and 100)
  )
);
--> statement-breakpoint
CREATE TABLE "mini_exam_materials" (
	"material_id" text PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"sub_category" text NOT NULL,
	"title" text NOT NULL,
	"tier" text NOT NULL,
	"priority" text NOT NULL,
	"target_questions" integer NOT NULL,
	"drill_mix" jsonb NOT NULL,
	"is_current_source" boolean DEFAULT true NOT NULL,
	"source_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mini_exam_materials_tier_chk" CHECK ("mini_exam_materials"."tier" in ('fundamental', 'intermediate', 'advanced')),
	CONSTRAINT "mini_exam_materials_priority_chk" CHECK ("mini_exam_materials"."priority" in ('core', 'high', 'very_high')),
	CONSTRAINT "mini_exam_materials_target_chk" CHECK ("mini_exam_materials"."target_questions" > 0)
);
--> statement-breakpoint
CREATE TABLE "mini_exam_mission_materials" (
	"mission_id" text NOT NULL,
	"material_id" text NOT NULL,
	"question_count" integer NOT NULL,
	"position" integer NOT NULL,
	"material_snapshot" jsonb NOT NULL,
	CONSTRAINT "mini_exam_mission_materials_pk" PRIMARY KEY("mission_id","material_id"),
	CONSTRAINT "mini_exam_mission_materials_count_chk" CHECK ("mini_exam_mission_materials"."question_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "mini_exam_mission_questions" (
	"mission_id" text NOT NULL,
	"question_id" text NOT NULL,
	"position" integer NOT NULL,
	"is_reused" boolean DEFAULT false NOT NULL,
	CONSTRAINT "mini_exam_mission_questions_pk" PRIMARY KEY("mission_id","question_id"),
	CONSTRAINT "mini_exam_mission_questions_position_chk" CHECK ("mini_exam_mission_questions"."position" between 1 and 30)
);
--> statement-breakpoint
CREATE TABLE "mini_exam_missions" (
	"mission_id" text PRIMARY KEY NOT NULL,
	"period_key" text NOT NULL,
	"level" text NOT NULL,
	"domain" text NOT NULL,
	"period_start" date NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"question_count" integer DEFAULT 0 NOT NULL,
	"reuse_notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"generation_version" integer NOT NULL,
	"generation_started_at" timestamp with time zone,
	"retry_after_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mini_exam_missions_period_key_unique" UNIQUE("period_key"),
	CONSTRAINT "mini_exam_missions_level_chk" CHECK ("mini_exam_missions"."level" in ('fundamental', 'intermediate', 'advanced')),
	CONSTRAINT "mini_exam_missions_status_chk" CHECK ("mini_exam_missions"."status" in ('generating', 'available', 'failed')),
	CONSTRAINT "mini_exam_missions_question_count_chk" CHECK ("mini_exam_missions"."question_count" >= 0 and "mini_exam_missions"."question_count" <= 30),
	CONSTRAINT "mini_exam_missions_deadline_chk" CHECK ("mini_exam_missions"."deadline_at" > "mini_exam_missions"."available_at")
);
--> statement-breakpoint
CREATE TABLE "mini_exam_question_bank" (
	"question_id" text PRIMARY KEY NOT NULL,
	"material_id" text NOT NULL,
	"source_tier" text NOT NULL,
	"difficulty" text NOT NULL,
	"question" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_option" text NOT NULL,
	"concept" text NOT NULL,
	"explanation" text NOT NULL,
	"distractor_rationales" jsonb NOT NULL,
	"source_version" integer NOT NULL,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mini_exam_question_bank_tier_chk" CHECK ("mini_exam_question_bank"."source_tier" in ('fundamental', 'intermediate', 'advanced')),
	CONSTRAINT "mini_exam_question_bank_difficulty_chk" CHECK ("mini_exam_question_bank"."difficulty" in ('easy', 'medium', 'hard')),
	CONSTRAINT "mini_exam_question_bank_correct_option_chk" CHECK ("mini_exam_question_bank"."correct_option" in ('A', 'B', 'C', 'D', 'E'))
);
--> statement-breakpoint
CREATE TABLE "mini_exam_scheduler_state" (
	"state_key" text PRIMARY KEY NOT NULL,
	"anchor_monday" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mini_exam_answers" ADD CONSTRAINT "mini_exam_answers_attempt_id_mini_exam_attempts_attempt_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."mini_exam_attempts"("attempt_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_answers" ADD CONSTRAINT "mini_exam_answers_question_id_mini_exam_question_bank_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."mini_exam_question_bank"("question_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_attempts" ADD CONSTRAINT "mini_exam_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_attempts" ADD CONSTRAINT "mini_exam_attempts_mission_id_mini_exam_missions_mission_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."mini_exam_missions"("mission_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_mission_materials" ADD CONSTRAINT "mini_exam_mission_materials_mission_id_mini_exam_missions_mission_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."mini_exam_missions"("mission_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_mission_materials" ADD CONSTRAINT "mini_exam_mission_materials_material_id_mini_exam_materials_material_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."mini_exam_materials"("material_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_mission_questions" ADD CONSTRAINT "mini_exam_mission_questions_mission_id_mini_exam_missions_mission_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."mini_exam_missions"("mission_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_mission_questions" ADD CONSTRAINT "mini_exam_mission_questions_question_id_mini_exam_question_bank_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."mini_exam_question_bank"("question_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mini_exam_question_bank" ADD CONSTRAINT "mini_exam_question_bank_material_id_mini_exam_materials_material_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."mini_exam_materials"("material_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "mini_exam_answers_attempt_question_uq" ON "mini_exam_answers" USING btree ("attempt_id","question_id");--> statement-breakpoint
CREATE INDEX "mini_exam_answers_attempt_idx" ON "mini_exam_answers" USING btree ("attempt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mini_exam_attempts_user_mission_uq" ON "mini_exam_attempts" USING btree ("user_id","mission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mini_exam_attempts_id_mission_uq" ON "mini_exam_attempts" USING btree ("attempt_id","mission_id");--> statement-breakpoint
CREATE INDEX "mini_exam_attempts_user_submitted_idx" ON "mini_exam_attempts" USING btree ("user_id","submitted_at");--> statement-breakpoint
CREATE INDEX "mini_exam_materials_domain_tier_idx" ON "mini_exam_materials" USING btree ("domain","tier","is_current_source");--> statement-breakpoint
CREATE UNIQUE INDEX "mini_exam_mission_materials_position_uq" ON "mini_exam_mission_materials" USING btree ("mission_id","position");--> statement-breakpoint
CREATE INDEX "mini_exam_mission_materials_material_idx" ON "mini_exam_mission_materials" USING btree ("material_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mini_exam_mission_questions_position_uq" ON "mini_exam_mission_questions" USING btree ("mission_id","position");--> statement-breakpoint
CREATE INDEX "mini_exam_mission_questions_question_idx" ON "mini_exam_mission_questions" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "mini_exam_missions_level_domain_period_idx" ON "mini_exam_missions" USING btree ("level","domain","period_start");--> statement-breakpoint
CREATE INDEX "mini_exam_missions_status_period_idx" ON "mini_exam_missions" USING btree ("status","period_start");--> statement-breakpoint
CREATE UNIQUE INDEX "mini_exam_question_bank_material_version_hash_uq" ON "mini_exam_question_bank" USING btree ("material_id","source_version","content_hash");--> statement-breakpoint
CREATE INDEX "mini_exam_question_bank_material_difficulty_idx" ON "mini_exam_question_bank" USING btree ("material_id","difficulty");--> statement-breakpoint
CREATE INDEX "mini_exam_question_bank_source_tier_idx" ON "mini_exam_question_bank" USING btree ("source_tier","material_id");