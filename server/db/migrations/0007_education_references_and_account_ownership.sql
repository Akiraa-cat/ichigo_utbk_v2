CREATE TABLE "higher_education_institutions" (
	"institution_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"institution_code" text NOT NULL,
	"institution_type" text,
	"institution_group" text,
	"institution_form" text,
	"status" text,
	"source_name" text NOT NULL,
	"source_url" text NOT NULL,
	"data_year" integer NOT NULL,
	"source_updated_at" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_programs" (
	"study_program_id" text PRIMARY KEY NOT NULL,
	"institution_id" text NOT NULL,
	"name" text NOT NULL,
	"program_code" text NOT NULL,
	"degree_level" text,
	"degree_group" text,
	"status" text NOT NULL,
	"source_name" text NOT NULL,
	"source_url" text NOT NULL,
	"data_year" integer NOT NULL,
	"source_updated_at" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "legacy_sheet_rows" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "_request_ledger" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "university_choice_1_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "study_program_choice_1_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "university_choice_2_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "study_program_choice_2_id" text;--> statement-breakpoint
ALTER TABLE "_vocabulary_import_batches" ADD COLUMN "user_id" text;--> statement-breakpoint
UPDATE "_request_ledger" SET "user_id" = (
  SELECT min("id") FROM "users" HAVING count(*) = 1
) WHERE "user_id" IS NULL AND EXISTS (SELECT 1 FROM "users" HAVING count(*) = 1);--> statement-breakpoint
UPDATE "_vocabulary_import_batches" AS batch
SET "user_id" = batch."state" ->> 'user_id'
WHERE batch."user_id" IS NULL
  AND batch."state" ? 'user_id'
  AND EXISTS (SELECT 1 FROM "users" WHERE "id" = batch."state" ->> 'user_id');--> statement-breakpoint
DO $$
DECLARE
  user_count integer;
  single_user_id text;
BEGIN
  SELECT count(*)::integer, min("id") INTO user_count, single_user_id FROM "users";
  IF user_count <> 1 AND (
    EXISTS (SELECT 1 FROM "_request_ledger" WHERE "user_id" IS NULL) OR
    EXISTS (SELECT 1 FROM "_vocabulary_import_batches" WHERE "user_id" IS NULL)
  ) THEN
    RAISE EXCEPTION 'Cannot safely assign legacy request data to an account; review existing users before applying this migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "_vocabulary_import_batches"
    WHERE "user_id" IS NULL AND "state" ? 'user_id'
  ) THEN
    RAISE EXCEPTION 'A legacy vocabulary import batch references an unknown account; review it before applying this migration.';
  END IF;
  IF user_count = 1 THEN
    UPDATE "_request_ledger" SET "user_id" = single_user_id WHERE "user_id" IS NULL;
    UPDATE "_vocabulary_import_batches" SET "user_id" = single_user_id WHERE "user_id" IS NULL;
  END IF;
END $$;--> statement-breakpoint
UPDATE "legacy_sheet_rows"
SET "user_id" = 'akiraatsuuu'
WHERE lower("sheet_name") IN (
  'settings',
  'applications',
  'tryout_scores',
  'study_sessions',
  'study_session_subtests',
  'schedule_entries',
  'notes',
  'note_subtests'
)
  AND "user_id" IS NULL
  AND EXISTS (SELECT 1 FROM "users" WHERE "id" = 'akiraatsuuu');--> statement-breakpoint
UPDATE "users" AS account
SET
  "target_university" = COALESCE(NULLIF(account."target_university", ''), (
    SELECT NULLIF(setting."setting_value" #>> '{}', '')
    FROM "settings" AS setting
    WHERE setting."user_id" = account."id" AND setting."setting_key" = 'target_university'
      AND jsonb_typeof(setting."setting_value") = 'string'
  )),
  "target_major" = COALESCE(NULLIF(account."target_major", ''), (
    SELECT NULLIF(setting."setting_value" #>> '{}', '')
    FROM "settings" AS setting
    WHERE setting."user_id" = account."id" AND setting."setting_key" = 'target_major'
      AND jsonb_typeof(setting."setting_value") = 'string'
  )),
  "target_score" = COALESCE(account."target_score", (
    SELECT CASE
      WHEN length(setting."setting_value" #>> '{}') BETWEEN 3 AND 4
        AND (setting."setting_value" #>> '{}') ~ '^\d+$'
        AND (setting."setting_value" #>> '{}')::numeric BETWEEN 100 AND 1000
      THEN (setting."setting_value" #>> '{}')::integer
      ELSE NULL
    END
    FROM "settings" AS setting
    WHERE setting."user_id" = account."id" AND setting."setting_key" = 'target_score'
      AND jsonb_typeof(setting."setting_value") = 'number'
  )),
  "target_subtests" = COALESCE(account."target_subtests", (
    SELECT NULLIF(setting."setting_value" #>> '{}', '')
    FROM "settings" AS setting
    WHERE setting."user_id" = account."id" AND setting."setting_key" = 'focus_subtests'
      AND jsonb_typeof(setting."setting_value") = 'string'
  ))
WHERE EXISTS (SELECT 1 FROM "settings" WHERE "user_id" = account."id");--> statement-breakpoint
ALTER TABLE "study_programs" ADD CONSTRAINT "study_programs_institution_id_higher_education_institutions_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."higher_education_institutions"("institution_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "higher_education_institutions_code_uq" ON "higher_education_institutions" USING btree ("institution_code");--> statement-breakpoint
CREATE INDEX "higher_education_institutions_name_lower_idx" ON "higher_education_institutions" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "study_programs_id_institution_uq" ON "study_programs" USING btree ("study_program_id","institution_id");--> statement-breakpoint
CREATE UNIQUE INDEX "study_programs_source_key_uq" ON "study_programs" USING btree ("institution_id","program_code","name","degree_level");--> statement-breakpoint
CREATE INDEX "study_programs_institution_name_lower_idx" ON "study_programs" USING btree ("institution_id",lower("name"));--> statement-breakpoint
ALTER TABLE "legacy_sheet_rows" ADD CONSTRAINT "legacy_sheet_rows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "_request_ledger" ADD CONSTRAINT "_request_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_university_choice_1_id_higher_education_institutions_institution_id_fk" FOREIGN KEY ("university_choice_1_id") REFERENCES "public"."higher_education_institutions"("institution_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_university_choice_2_id_higher_education_institutions_institution_id_fk" FOREIGN KEY ("university_choice_2_id") REFERENCES "public"."higher_education_institutions"("institution_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_choice_1_program_institution_fk" FOREIGN KEY ("study_program_choice_1_id","university_choice_1_id") REFERENCES "public"."study_programs"("study_program_id","institution_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_choice_2_program_institution_fk" FOREIGN KEY ("study_program_choice_2_id","university_choice_2_id") REFERENCES "public"."study_programs"("study_program_id","institution_id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "_vocabulary_import_batches" ADD CONSTRAINT "_vocabulary_import_batches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "legacy_sheet_rows_user_id_idx" ON "legacy_sheet_rows" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "request_ledger_user_id_idx" ON "_request_ledger" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "users_university_choice_1_idx" ON "users" USING btree ("university_choice_1_id");--> statement-breakpoint
CREATE INDEX "users_university_choice_2_idx" ON "users" USING btree ("university_choice_2_id");--> statement-breakpoint
CREATE INDEX "vocabulary_import_batches_user_id_idx" ON "_vocabulary_import_batches" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_choice_1_pair_chk" CHECK (("users"."university_choice_1_id" is null) = ("users"."study_program_choice_1_id" is null));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_choice_2_pair_chk" CHECK (("users"."university_choice_2_id" is null) = ("users"."study_program_choice_2_id" is null));