CREATE TABLE "concept_checkpoint_attempts" (
	"attempt_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"node_id" text,
	"content_id" text,
	"questions" jsonb NOT NULL,
	"responses" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"correct_count" integer DEFAULT 0 NOT NULL,
	"total_questions" integer NOT NULL,
	"accuracy" real,
	"difficulty_scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"mastery_status_after" text,
	"created_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "concept_checkpoint_attempts_target_chk" CHECK (("concept_checkpoint_attempts"."node_id" is not null and "concept_checkpoint_attempts"."content_id" is null) or ("concept_checkpoint_attempts"."node_id" is null and "concept_checkpoint_attempts"."content_id" is not null)),
	CONSTRAINT "concept_checkpoint_attempts_status_chk" CHECK ("concept_checkpoint_attempts"."status" in ('in_progress', 'completed')),
	CONSTRAINT "concept_checkpoint_attempts_counts_chk" CHECK ("concept_checkpoint_attempts"."total_questions" between 3 and 5 and "concept_checkpoint_attempts"."correct_count" >= 0 and "concept_checkpoint_attempts"."correct_count" <= "concept_checkpoint_attempts"."total_questions"),
	CONSTRAINT "concept_checkpoint_attempts_accuracy_chk" CHECK ("concept_checkpoint_attempts"."accuracy" is null or ("concept_checkpoint_attempts"."accuracy" >= 0 and "concept_checkpoint_attempts"."accuracy" <= 100)),
	CONSTRAINT "concept_checkpoint_attempts_mastery_chk" CHECK ("concept_checkpoint_attempts"."mastery_status_after" is null or "concept_checkpoint_attempts"."mastery_status_after" in ('unlearned', 'learning', 'reinforcement', 'mastered'))
);
--> statement-breakpoint
CREATE TABLE "concept_mastery" (
	"mastery_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"node_id" text,
	"content_id" text,
	"mastery_status" text DEFAULT 'unlearned' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"qualifying_streak" integer DEFAULT 0 NOT NULL,
	"best_accuracy" real,
	"last_accuracy" real,
	"last_completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "concept_mastery_target_chk" CHECK (("concept_mastery"."node_id" is not null and "concept_mastery"."content_id" is null) or ("concept_mastery"."node_id" is null and "concept_mastery"."content_id" is not null)),
	CONSTRAINT "concept_mastery_status_chk" CHECK ("concept_mastery"."mastery_status" in ('unlearned', 'learning', 'reinforcement', 'mastered')),
	CONSTRAINT "concept_mastery_counts_chk" CHECK ("concept_mastery"."attempts" >= 0 and "concept_mastery"."qualifying_streak" >= 0 and "concept_mastery"."qualifying_streak" <= "concept_mastery"."attempts"),
	CONSTRAINT "concept_mastery_accuracy_chk" CHECK (("concept_mastery"."best_accuracy" is null or ("concept_mastery"."best_accuracy" >= 0 and "concept_mastery"."best_accuracy" <= 100)) and ("concept_mastery"."last_accuracy" is null or ("concept_mastery"."last_accuracy" >= 0 and "concept_mastery"."last_accuracy" <= 100)))
);
--> statement-breakpoint
ALTER TABLE "concept_checkpoint_attempts" ADD CONSTRAINT "concept_checkpoint_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "concept_checkpoint_attempts" ADD CONSTRAINT "concept_checkpoint_attempts_content_id_materi_contents_content_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "concept_mastery" ADD CONSTRAINT "concept_mastery_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "concept_mastery" ADD CONSTRAINT "concept_mastery_content_id_materi_contents_content_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "concept_checkpoint_attempts_user_node_created_idx" ON "concept_checkpoint_attempts" USING btree ("user_id","node_id","created_at");--> statement-breakpoint
CREATE INDEX "concept_checkpoint_attempts_user_content_created_idx" ON "concept_checkpoint_attempts" USING btree ("user_id","content_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "concept_mastery_user_node_uq" ON "concept_mastery" USING btree ("user_id","node_id") WHERE "concept_mastery"."node_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "concept_mastery_user_content_uq" ON "concept_mastery" USING btree ("user_id","content_id") WHERE "concept_mastery"."content_id" is not null;