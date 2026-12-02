CREATE TABLE "activity_types" (
	"activity_code" text PRIMARY KEY NOT NULL,
	"activity_name" text NOT NULL,
	"background_color" text,
	"text_color" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" text DEFAULT 'TRUE' NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"application_id" text PRIMARY KEY NOT NULL,
	"application_name" text NOT NULL,
	"chart_color" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legacy_sheet_rows" (
	"sheet_name" text NOT NULL,
	"source_row" integer NOT NULL,
	"source_values" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_subtests" (
	"note_subtest_id" text PRIMARY KEY NOT NULL,
	"note_id" text NOT NULL,
	"subtest_code" text NOT NULL,
	"created_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"note_id" text PRIMARY KEY NOT NULL,
	"note_date" date NOT NULL,
	"category" text NOT NULL,
	"content" text NOT NULL,
	"tryout_id" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "notes_category_chk" CHECK ("notes"."category" in ('UTBK', 'RANDOM'))
);
--> statement-breakpoint
CREATE TABLE "_request_ledger" (
	"request_id" text PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"payload_hash" text NOT NULL,
	"status" text NOT NULL,
	"entity_id" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"result" jsonb
);
--> statement-breakpoint
CREATE TABLE "schedule_entries" (
	"schedule_id" text PRIMARY KEY NOT NULL,
	"schedule_date" date NOT NULL,
	"activity_code" text NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"setting_key" text PRIMARY KEY NOT NULL,
	"setting_value" jsonb NOT NULL,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_session_subtests" (
	"session_subtest_id" text PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"subtest_code" text NOT NULL,
	"created_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_sessions" (
	"session_id" text PRIMARY KEY NOT NULL,
	"study_date" date NOT NULL,
	"start_time" time,
	"duration_minutes" integer,
	"notes" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "study_sessions_duration_chk" CHECK ("study_sessions"."duration_minutes" is null or "study_sessions"."duration_minutes" between 1 and 1440)
);
--> statement-breakpoint
CREATE TABLE "tryout_scores" (
	"tryout_id" text PRIMARY KEY NOT NULL,
	"application_id" text,
	"tryout_name" text NOT NULL,
	"tryout_date" date NOT NULL,
	"PU" real,
	"PPU" real,
	"PBM" real,
	"PK" real,
	"LBI" real,
	"LBE" real,
	"PM" real,
	"overall_score" real,
	"notes" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "tryout_scores_score_range_chk" CHECK (
    ("tryout_scores"."PU" is null or "tryout_scores"."PU" between 100 and 1000) and
    ("tryout_scores"."PPU" is null or "tryout_scores"."PPU" between 100 and 1000) and
    ("tryout_scores"."PBM" is null or "tryout_scores"."PBM" between 100 and 1000) and
    ("tryout_scores"."PK" is null or "tryout_scores"."PK" between 100 and 1000) and
    ("tryout_scores"."LBI" is null or "tryout_scores"."LBI" between 100 and 1000) and
    ("tryout_scores"."LBE" is null or "tryout_scores"."LBE" between 100 and 1000) and
    ("tryout_scores"."PM" is null or "tryout_scores"."PM" between 100 and 1000) and
    ("tryout_scores"."overall_score" is null or "tryout_scores"."overall_score" between 100 and 1000)
  )
);
--> statement-breakpoint
CREATE TABLE "vocabularies" (
	"vocabulary_id" text PRIMARY KEY NOT NULL,
	"language" text NOT NULL,
	"word" text NOT NULL,
	"word_key" text NOT NULL,
	"part_of_speech" text NOT NULL,
	"definition" text NOT NULL,
	"example_sentence" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "vocabularies_language_chk" CHECK ("vocabularies"."language" in ('EN', 'ID')),
	CONSTRAINT "vocabularies_pos_chk" CHECK ("vocabularies"."part_of_speech" in ('VERB', 'NOUN', 'ADJ', 'ADV'))
);
--> statement-breakpoint
CREATE TABLE "_vocabulary_import_batches" (
	"import_id" text NOT NULL,
	"batch_number" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"status" text NOT NULL,
	"state" jsonb NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "vocabulary_synonyms" (
	"synonym_id" text PRIMARY KEY NOT NULL,
	"vocabulary_id" text NOT NULL,
	"synonym" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone,
	"legacy_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "note_subtests" ADD CONSTRAINT "note_subtests_note_id_notes_note_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("note_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_tryout_id_tryout_scores_tryout_id_fk" FOREIGN KEY ("tryout_id") REFERENCES "public"."tryout_scores"("tryout_id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD CONSTRAINT "schedule_entries_activity_code_activity_types_activity_code_fk" FOREIGN KEY ("activity_code") REFERENCES "public"."activity_types"("activity_code") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "study_session_subtests" ADD CONSTRAINT "study_session_subtests_session_id_study_sessions_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."study_sessions"("session_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tryout_scores" ADD CONSTRAINT "tryout_scores_application_id_applications_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("application_id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "vocabulary_synonyms" ADD CONSTRAINT "vocabulary_synonyms_vocabulary_id_vocabularies_vocabulary_id_fk" FOREIGN KEY ("vocabulary_id") REFERENCES "public"."vocabularies"("vocabulary_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "applications_name_lower_uq" ON "applications" USING btree (lower("application_name"));--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_sheet_rows_sheet_row_uq" ON "legacy_sheet_rows" USING btree ("sheet_name","source_row");--> statement-breakpoint
CREATE INDEX "legacy_sheet_rows_sheet_name_idx" ON "legacy_sheet_rows" USING btree ("sheet_name");--> statement-breakpoint
CREATE UNIQUE INDEX "note_subtests_note_code_uq" ON "note_subtests" USING btree ("note_id","subtest_code");--> statement-breakpoint
CREATE INDEX "note_subtests_subtest_code_idx" ON "note_subtests" USING btree ("subtest_code");--> statement-breakpoint
CREATE INDEX "notes_note_date_created_at_idx" ON "notes" USING btree ("note_date","created_at");--> statement-breakpoint
CREATE INDEX "notes_tryout_id_idx" ON "notes" USING btree ("tryout_id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_entries_date_activity_uq" ON "schedule_entries" USING btree ("schedule_date","activity_code");--> statement-breakpoint
CREATE INDEX "schedule_entries_schedule_date_idx" ON "schedule_entries" USING btree ("schedule_date");--> statement-breakpoint
CREATE UNIQUE INDEX "study_session_subtests_session_code_uq" ON "study_session_subtests" USING btree ("session_id","subtest_code");--> statement-breakpoint
CREATE INDEX "study_session_subtests_subtest_code_idx" ON "study_session_subtests" USING btree ("subtest_code");--> statement-breakpoint
CREATE INDEX "study_sessions_study_date_idx" ON "study_sessions" USING btree ("study_date");--> statement-breakpoint
CREATE INDEX "tryout_scores_application_id_idx" ON "tryout_scores" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "tryout_scores_tryout_date_idx" ON "tryout_scores" USING btree ("tryout_date");--> statement-breakpoint
CREATE UNIQUE INDEX "vocabularies_language_word_key_uq" ON "vocabularies" USING btree ("language","word_key");--> statement-breakpoint
CREATE INDEX "vocabularies_language_idx" ON "vocabularies" USING btree ("language");--> statement-breakpoint
CREATE INDEX "vocabularies_word_lower_idx" ON "vocabularies" USING btree (lower("word"));--> statement-breakpoint
CREATE UNIQUE INDEX "vocabulary_import_batches_import_batch_uq" ON "_vocabulary_import_batches" USING btree ("import_id","batch_number");--> statement-breakpoint
CREATE INDEX "vocabulary_synonyms_vocabulary_id_sort_idx" ON "vocabulary_synonyms" USING btree ("vocabulary_id","sort_order");