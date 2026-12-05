CREATE TABLE "materi_drafts" (
	"draft_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"folder_id" text NOT NULL,
	"topic" text NOT NULL,
	"title" text NOT NULL,
	"content_data" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_content_id" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "materi_drafts_status_chk" CHECK ("materi_drafts"."status" in ('draft', 'approved', 'declined')),
	CONSTRAINT "materi_drafts_approval_content_chk" CHECK (("materi_drafts"."status" = 'approved' and "materi_drafts"."published_content_id" is not null) or ("materi_drafts"."status" <> 'approved' and "materi_drafts"."published_content_id" is null))
);
--> statement-breakpoint
ALTER TABLE "materi_contents" DROP CONSTRAINT "materi_contents_vocabulary_fields_chk";--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_folder_id_materi_folders_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."materi_folders"("folder_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_published_content_id_materi_contents_content_id_fk" FOREIGN KEY ("published_content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "materi_drafts_user_status_updated_idx" ON "materi_drafts" USING btree ("user_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "materi_drafts_folder_status_idx" ON "materi_drafts" USING btree ("folder_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "materi_drafts_published_content_uq" ON "materi_drafts" USING btree ("published_content_id");--> statement-breakpoint
ALTER TABLE "materi_contents" ADD CONSTRAINT "materi_contents_vocabulary_fields_chk" CHECK ("materi_contents"."content_type" <> 'vocabulary' or ("materi_contents"."word" is not null and "materi_contents"."definition" is not null));
--> statement-breakpoint
WITH RECURSIVE legacy_folders(folder_id) AS (
	SELECT folder_id
	FROM materi_folders
	WHERE folder_id IN ('materi-bahasa-baku-baku', 'materi-bahasa-baku-tidak-baku')
		AND parent_folder_id = 'materi-bahasa-baku'
	UNION ALL
	SELECT child.folder_id
	FROM materi_folders child
	JOIN legacy_folders legacy ON child.parent_folder_id = legacy.folder_id
)
UPDATE materi_contents content
SET folder_id = 'materi-bahasa-baku', updated_at = now()
WHERE content.folder_id IN (SELECT folder_id FROM legacy_folders)
	AND EXISTS (SELECT 1 FROM materi_folders WHERE folder_id = 'materi-bahasa-baku');
--> statement-breakpoint
DELETE FROM materi_folders
WHERE folder_id IN ('materi-bahasa-baku-baku', 'materi-bahasa-baku-tidak-baku');
--> statement-breakpoint
UPDATE materi_folders
SET name = 'Bahasa Baku & Tidak Baku',
	slug = 'bahasa-baku-tidak-baku',
	description = 'Pasangan kosakata bahasa Indonesia baku dan bentuk yang perlu ditinjau.',
	updated_at = now()
WHERE folder_id = 'materi-bahasa-baku';
--> statement-breakpoint
WITH pair_seed(standard_word, nonstandard_words, sort_order, definition, review_note) AS (
	VALUES
		('Abjad', ARRAY['Abjat']::text[], 1, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Aktivitas', ARRAY['Aktifitas']::text[], 2, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Analisis', ARRAY['Analisa']::text[], 3, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Antre', ARRAY['Antri']::text[], 4, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Apotek', ARRAY['Apotik']::text[], 5, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Asas', ARRAY['Azas']::text[], 6, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Atlet', ARRAY['Atlit']::text[], 7, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Atmosfer', ARRAY['Atmosfir']::text[], 8, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Besok', ARRAY['Esok', 'Besuk']::text[], 9, 'Esok dapat digunakan dalam makna hari setelah hari ini dalam ragam formal. Besuk merupakan bentuk yang perlu diperiksa klasifikasinya.', 'Esok dapat digunakan dalam makna hari setelah hari ini dalam ragam formal; Besuk perlu diperiksa klasifikasinya.'),
		('Cabai', ARRAY['Cabe']::text[], 10, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Cendekiawan', ARRAY['Cendikiawan']::text[], 11, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Diagnosis', ARRAY['Diagnosa']::text[], 12, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Efektif', ARRAY['Efektip']::text[], 13, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Ekstrem', ARRAY['Ekstrim']::text[], 14, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Februari', ARRAY['Pebruari']::text[], 15, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Frekuensi', ARRAY['Frekwensi']::text[], 16, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Hakikat', ARRAY['Hakekat']::text[], 17, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Ijazah', ARRAY['Ijasah']::text[], 18, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Izin', ARRAY['Ijin']::text[], 19, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Jadwal', ARRAY['Jadual']::text[], 20, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Jenderal', ARRAY['Jendral']::text[], 21, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Kaidah', ARRAY['Kaedah']::text[], 22, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Karier', ARRAY['Karir']::text[], 23, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Kuitansi', ARRAY['Kwitansi']::text[], 24, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.'),
		('Risiko', ARRAY['Resiko']::text[], 25, 'Definisi dan klasifikasi belum diverifikasi; pasangan kata ini mengikuti daftar awal.', 'Pasangan dari daftar awal; verifikasi makna dan klasifikasi sebelum digunakan sebagai rujukan.')
),
updated_existing AS (
	UPDATE materi_contents content
	SET folder_id = 'materi-bahasa-baku',
		title = seed.standard_word,
		content_data = COALESCE(content.content_data, '{}'::jsonb) || jsonb_build_object(
			'vocabularyPair', jsonb_build_object(
				'standardWord', seed.standard_word,
				'nonstandardWords', to_jsonb(seed.nonstandard_words),
				'reviewNote', seed.review_note
			)
		),
		definition = COALESCE(NULLIF(content.definition, ''), seed.definition),
		classification_suggestion = NULL,
		review_status = 'review_required',
		sort_order = seed.sort_order,
		updated_at = now()
	FROM pair_seed seed
	WHERE content.content_type = 'vocabulary'
		AND lower(content.word) = lower(seed.standard_word)
	RETURNING content.content_id
)
INSERT INTO materi_contents (
	content_id, folder_id, content_type, title, content_data, word, definition,
	example_usage, classification_suggestion, review_status, sort_order, created_at, updated_at
)
SELECT
	'materi-vocabulary-seed-' || lower(regexp_replace(seed.standard_word, '[^a-z0-9]+', '-', 'g')),
	'materi-bahasa-baku',
	'vocabulary',
	seed.standard_word,
	jsonb_build_object(
		'vocabularyPair', jsonb_build_object(
			'standardWord', seed.standard_word,
			'nonstandardWords', to_jsonb(seed.nonstandard_words),
			'reviewNote', seed.review_note
		)
	),
	seed.standard_word,
	seed.definition,
	NULL,
	NULL,
	'review_required',
	seed.sort_order,
	now(),
	now()
FROM pair_seed seed
WHERE NOT EXISTS (
	SELECT 1
	FROM materi_contents existing
	WHERE existing.content_type = 'vocabulary'
		AND lower(existing.word) = lower(seed.standard_word)
)
ON CONFLICT DO NOTHING;