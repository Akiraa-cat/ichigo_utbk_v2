CREATE TABLE "materi_contents" (
	"content_id" text PRIMARY KEY NOT NULL,
	"folder_id" text NOT NULL,
	"content_type" text NOT NULL,
	"title" text NOT NULL,
	"content_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"word" text,
	"definition" text,
	"example_usage" text,
	"kbbi_reference" text,
	"classification_suggestion" text,
	"review_status" text DEFAULT 'not_required' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "materi_contents_type_chk" CHECK ("materi_contents"."content_type" in ('vocabulary', 'lesson')),
	CONSTRAINT "materi_contents_review_status_chk" CHECK ("materi_contents"."review_status" in ('not_required', 'review_required', 'verified')),
	CONSTRAINT "materi_contents_vocabulary_fields_chk" CHECK ("materi_contents"."content_type" <> 'vocabulary' or ("materi_contents"."word" is not null and "materi_contents"."definition" is not null and "materi_contents"."example_usage" is not null))
);
--> statement-breakpoint
CREATE TABLE "materi_folders" (
	"folder_id" text PRIMARY KEY NOT NULL,
	"parent_folder_id" text,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "materi_folders_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "materi_progress" (
	"user_id" text NOT NULL,
	"content_id" text NOT NULL,
	"mastery_status" text DEFAULT 'unlearned' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"correct_attempts" integer DEFAULT 0 NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "materi_progress_user_content_pk" PRIMARY KEY("user_id","content_id"),
	CONSTRAINT "materi_progress_mastery_status_chk" CHECK ("materi_progress"."mastery_status" in ('unlearned', 'mastered')),
	CONSTRAINT "materi_progress_attempts_chk" CHECK ("materi_progress"."attempts" >= 0 and "materi_progress"."correct_attempts" >= 0 and "materi_progress"."correct_attempts" <= "materi_progress"."attempts")
);
--> statement-breakpoint
ALTER TABLE "materi_contents" ADD CONSTRAINT "materi_contents_folder_id_materi_folders_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."materi_folders"("folder_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_folders" ADD CONSTRAINT "materi_folders_parent_fk" FOREIGN KEY ("parent_folder_id") REFERENCES "public"."materi_folders"("folder_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_progress" ADD CONSTRAINT "materi_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_progress" ADD CONSTRAINT "materi_progress_content_id_materi_contents_content_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "materi_contents_folder_sort_idx" ON "materi_contents" USING btree ("folder_id","sort_order");--> statement-breakpoint
CREATE INDEX "materi_contents_type_idx" ON "materi_contents" USING btree ("content_type");--> statement-breakpoint
CREATE UNIQUE INDEX "materi_contents_vocabulary_word_uq" ON "materi_contents" USING btree (lower("word")) WHERE "materi_contents"."content_type" = 'vocabulary';--> statement-breakpoint
CREATE INDEX "materi_folders_parent_sort_idx" ON "materi_folders" USING btree ("parent_folder_id","sort_order");--> statement-breakpoint
CREATE INDEX "materi_progress_content_idx" ON "materi_progress" USING btree ("content_id");
--> statement-breakpoint
INSERT INTO "materi_folders" ("folder_id", "parent_folder_id", "name", "slug", "description", "sort_order", "created_at", "updated_at")
VALUES
  ('materi-bahasa-baku', NULL, 'Bahasa Baku', 'bahasa-baku', 'Kartu kosakata bahasa Indonesia baku dan tidak baku.', 1, now(), now()),
  ('materi-matematika', NULL, 'Matematika', 'matematika', 'Konsep dan latihan penalaran matematika.', 2, now(), now())
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "materi_folders" ("folder_id", "parent_folder_id", "name", "slug", "description", "sort_order", "created_at", "updated_at")
VALUES
  ('materi-bahasa-baku-baku', 'materi-bahasa-baku', 'Baku', 'bahasa-baku-baku', 'Kosakata yang telah ditinjau sebagai bentuk baku.', 1, now(), now()),
  ('materi-bahasa-baku-tidak-baku', 'materi-bahasa-baku', 'Tidak Baku', 'bahasa-baku-tidak-baku', 'Kosakata yang menunggu atau memerlukan tinjauan.', 2, now(), now()),
  ('materi-matematika-pythagoras', 'materi-matematika', 'Teorema Pythagoras', 'matematika-teorema-pythagoras', 'Hubungan sisi-sisi pada segitiga siku-siku.', 1, now(), now())
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "materi_contents" (
  "content_id", "folder_id", "content_type", "title", "content_data", "sort_order", "created_at", "updated_at"
)
VALUES (
  'materi-content-pythagoras',
  'materi-matematika-pythagoras',
  'lesson',
  'Teorema Pythagoras',
  '{
    "intro": "Teorema Pythagoras menjelaskan hubungan panjang sisi pada segitiga siku-siku.",
    "blocks": [
      {"type":"text","heading":"Konsep","body":"Pada segitiga siku-siku, jumlah kuadrat kedua sisi yang membentuk sudut siku-siku sama dengan kuadrat sisi miring."},
      {"type":"formula","heading":"Rumus","formula":"a² + b² = c²","caption":"c adalah sisi miring (hipotenusa)."},
      {"type":"right_triangle","labels":{"a":"3","b":"4","c":"5"}},
      {"type":"example","heading":"Contoh soal","question":"Sebuah segitiga siku-siku memiliki sisi tegak 6 cm dan 8 cm. Berapa panjang sisi miringnya?","solution":"c² = 6² + 8² = 36 + 64 = 100, sehingga c = √100.","answer":"10 cm"},
      {"type":"practice","heading":"Latihan","questions":[{"question":"Sisi siku-siku sebuah segitiga adalah 5 cm dan 12 cm. Berapa sisi miringnya?","answer":"13 cm","explanation":"√(5² + 12²) = √169 = 13."},{"question":"Sisi miring 10 cm dan salah satu sisi siku-siku 6 cm. Berapa sisi lainnya?","answer":"8 cm","explanation":"√(10² - 6²) = √64 = 8."}]}
    ]
  }'::jsonb,
  1,
  now(),
  now()
)
ON CONFLICT ("content_id") DO NOTHING;