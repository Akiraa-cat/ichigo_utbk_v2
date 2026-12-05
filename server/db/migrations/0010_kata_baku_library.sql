CREATE TABLE "kata_baku_pairs" (
	"pair_id" text PRIMARY KEY NOT NULL,
	"standard_word" text NOT NULL,
	"word_forms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"definition" text,
	"example_usage" text,
	"kbbi_reference" text,
	"review_note" text,
	"review_status" text DEFAULT 'review_required' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "kata_baku_pairs_word_forms_array_chk" CHECK (jsonb_typeof("kata_baku_pairs"."word_forms") = 'array'),
	CONSTRAINT "kata_baku_pairs_review_status_chk" CHECK ("kata_baku_pairs"."review_status" in ('review_required', 'verified'))
);
--> statement-breakpoint
CREATE TABLE "kata_baku_progress" (
	"user_id" text NOT NULL,
	"pair_id" text NOT NULL,
	"mastery_status" text DEFAULT 'unlearned' NOT NULL,
	"flashcards_completed" integer DEFAULT 0 NOT NULL,
	"study_attempts" integer DEFAULT 0 NOT NULL,
	"correct_answers" integer DEFAULT 0 NOT NULL,
	"incorrect_answers" integer DEFAULT 0 NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "kata_baku_progress_user_pair_pk" PRIMARY KEY("user_id","pair_id"),
	CONSTRAINT "kata_baku_progress_mastery_status_chk" CHECK ("kata_baku_progress"."mastery_status" in ('unlearned', 'mastered')),
	CONSTRAINT "kata_baku_progress_counts_chk" CHECK ("kata_baku_progress"."flashcards_completed" >= 0 and "kata_baku_progress"."study_attempts" >= 0 and "kata_baku_progress"."correct_answers" >= 0 and "kata_baku_progress"."incorrect_answers" >= 0 and "kata_baku_progress"."correct_answers" + "kata_baku_progress"."incorrect_answers" = "kata_baku_progress"."study_attempts")
);
--> statement-breakpoint
ALTER TABLE "materi_contents" DROP CONSTRAINT "materi_contents_vocabulary_fields_chk";--> statement-breakpoint
ALTER TABLE "materi_contents" DROP CONSTRAINT "materi_contents_type_chk";--> statement-breakpoint
DROP INDEX "materi_contents_vocabulary_word_uq";--> statement-breakpoint
ALTER TABLE "materi_contents" ALTER COLUMN "content_type" SET DEFAULT 'lesson';--> statement-breakpoint
ALTER TABLE "kata_baku_progress" ADD CONSTRAINT "kata_baku_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "kata_baku_progress" ADD CONSTRAINT "kata_baku_progress_pair_id_kata_baku_pairs_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."kata_baku_pairs"("pair_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "kata_baku_pairs_standard_word_uq" ON "kata_baku_pairs" USING btree (lower("standard_word"));--> statement-breakpoint
CREATE INDEX "kata_baku_pairs_sort_idx" ON "kata_baku_pairs" USING btree ("sort_order","standard_word");--> statement-breakpoint
CREATE INDEX "kata_baku_progress_pair_idx" ON "kata_baku_progress" USING btree ("pair_id");--> statement-breakpoint
INSERT INTO "kata_baku_pairs" (
	"pair_id", "standard_word", "word_forms", "definition", "example_usage",
	"kbbi_reference", "review_note", "review_status", "sort_order", "created_at", "updated_at"
)
SELECT
	content."content_id",
	COALESCE(content."content_data" #>> '{vocabularyPair,standardWord}', content."word"),
	COALESCE((
		SELECT jsonb_agg(
			jsonb_build_object(
				'word', form.word,
				'classification', CASE
					WHEN lower(COALESCE(content."content_data" #>> '{vocabularyPair,standardWord}', content."word")) = 'besok'
						AND lower(form.word) = 'esok' THEN 'standard_variant'
					WHEN lower(COALESCE(content."content_data" #>> '{vocabularyPair,standardWord}', content."word")) = 'besok'
						AND lower(form.word) = 'besuk' THEN 'needs_review'
					ELSE 'nonstandard'
				END
			) ORDER BY form.ordinality
		)
		FROM jsonb_array_elements_text(
			CASE
				WHEN jsonb_typeof(content."content_data" #> '{vocabularyPair,nonstandardWords}') = 'array'
					THEN content."content_data" #> '{vocabularyPair,nonstandardWords}'
				ELSE '[]'::jsonb
			END
		) WITH ORDINALITY AS form(word, ordinality)
	), '[]'::jsonb),
	content."definition",
	content."example_usage",
	content."kbbi_reference",
	content."content_data" #>> '{vocabularyPair,reviewNote}',
	CASE WHEN content."review_status" = 'verified' THEN 'verified' ELSE 'review_required' END,
	content."sort_order",
	content."created_at",
	content."updated_at"
FROM "materi_contents" content
WHERE content."content_type" = 'vocabulary'
ON CONFLICT DO NOTHING;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM "materi_contents" content
		LEFT JOIN "kata_baku_pairs" pair ON pair."pair_id" = content."content_id"
		WHERE content."content_type" = 'vocabulary' AND pair."pair_id" IS NULL
	)
	THEN
		RAISE EXCEPTION 'Cannot remove vocabulary content that was not transferred to Kata Baku.';
	END IF;
END $$;--> statement-breakpoint
INSERT INTO "kata_baku_progress" (
	"user_id", "pair_id", "mastery_status", "flashcards_completed", "study_attempts",
	"correct_answers", "incorrect_answers", "last_reviewed_at", "updated_at"
)
SELECT
	progress."user_id",
	progress."content_id",
	progress."mastery_status",
	0,
	progress."attempts",
	progress."correct_attempts",
	progress."attempts" - progress."correct_attempts",
	progress."last_reviewed_at",
	progress."updated_at"
FROM "materi_progress" progress
JOIN "materi_contents" content ON content."content_id" = progress."content_id"
WHERE content."content_type" = 'vocabulary'
ON CONFLICT ("user_id", "pair_id") DO NOTHING;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM "materi_progress" progress
		JOIN "materi_contents" content ON content."content_id" = progress."content_id"
		LEFT JOIN "kata_baku_progress" migrated
			ON migrated."user_id" = progress."user_id" AND migrated."pair_id" = progress."content_id"
		WHERE content."content_type" = 'vocabulary' AND migrated."pair_id" IS NULL
	)
	THEN
		RAISE EXCEPTION 'Cannot remove vocabulary progress that was not transferred to Kata Baku.';
	END IF;
END $$;--> statement-breakpoint
DELETE FROM "materi_contents" WHERE "content_type" = 'vocabulary';--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (
		WITH RECURSIVE legacy_folders(folder_id) AS (
			SELECT "folder_id" FROM "materi_folders" WHERE "folder_id" = 'materi-bahasa-baku'
			UNION ALL
			SELECT child."folder_id"
			FROM "materi_folders" child
			JOIN legacy_folders parent ON child."parent_folder_id" = parent.folder_id
		)
		SELECT 1
		FROM "materi_contents" content
		JOIN legacy_folders folder ON content."folder_id" = folder.folder_id
	)
	THEN
		RAISE EXCEPTION 'Cannot remove Bahasa Baku folder while non-vocabulary Materi content remains.';
	END IF;
	IF EXISTS (
		WITH RECURSIVE legacy_folders(folder_id) AS (
			SELECT "folder_id" FROM "materi_folders" WHERE "folder_id" = 'materi-bahasa-baku'
			UNION ALL
			SELECT child."folder_id"
			FROM "materi_folders" child
			JOIN legacy_folders parent ON child."parent_folder_id" = parent.folder_id
		)
		SELECT 1
		FROM "materi_drafts" draft
		JOIN legacy_folders folder ON draft."folder_id" = folder.folder_id
	)
	AND NOT EXISTS (
		SELECT 1 FROM "materi_folders" WHERE "folder_id" = 'materi-matematika'
	)
	THEN
		RAISE EXCEPTION 'Cannot preserve legacy-folder drafts because the Mathematics folder is missing.';
	END IF;
END $$;--> statement-breakpoint
WITH RECURSIVE legacy_folders(folder_id) AS (
	SELECT "folder_id" FROM "materi_folders" WHERE "folder_id" = 'materi-bahasa-baku'
	UNION ALL
	SELECT child."folder_id"
	FROM "materi_folders" child
	JOIN legacy_folders parent ON child."parent_folder_id" = parent.folder_id
)
UPDATE "materi_drafts" draft
SET "folder_id" = 'materi-matematika', "updated_at" = now()
WHERE draft."folder_id" IN (SELECT folder_id FROM legacy_folders);--> statement-breakpoint
DELETE FROM "materi_folders" WHERE "folder_id" = 'materi-bahasa-baku';--> statement-breakpoint
ALTER TABLE "materi_contents" DROP COLUMN "word";--> statement-breakpoint
ALTER TABLE "materi_contents" DROP COLUMN "definition";--> statement-breakpoint
ALTER TABLE "materi_contents" DROP COLUMN "example_usage";--> statement-breakpoint
ALTER TABLE "materi_contents" DROP COLUMN "kbbi_reference";--> statement-breakpoint
ALTER TABLE "materi_contents" DROP COLUMN "classification_suggestion";--> statement-breakpoint
ALTER TABLE "materi_contents" ADD CONSTRAINT "materi_contents_type_chk" CHECK ("materi_contents"."content_type" = 'lesson');