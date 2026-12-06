CREATE TABLE "materi_content_versions" (
	"version_id" text PRIMARY KEY NOT NULL,
	"content_id" text NOT NULL,
	"created_by" text NOT NULL,
	"version_number" integer NOT NULL,
	"title" text NOT NULL,
	"content_data" jsonb NOT NULL,
	"review_status" text NOT NULL,
	"change_summary" text NOT NULL,
	"created_at" timestamp with time zone,
	CONSTRAINT "materi_content_versions_number_chk" CHECK ("materi_content_versions"."version_number" > 0),
	CONSTRAINT "materi_content_versions_review_status_chk" CHECK ("materi_content_versions"."review_status" in ('not_required', 'review_required', 'verified'))
);
--> statement-breakpoint
DROP INDEX "materi_drafts_published_content_uq";--> statement-breakpoint
ALTER TABLE "materi_contents" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "subject_name" text DEFAULT 'Matematika' NOT NULL;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "folder_path" text DEFAULT 'Matematika' NOT NULL;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "folder_description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "depth" text DEFAULT 'intermediate' NOT NULL;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "language" text DEFAULT 'Bahasa Indonesia' NOT NULL;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "revision_source_content_id" text;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "revision_target_content_id" text;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "revision_target_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "revision_scope" text;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "revision_section_index" integer;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD COLUMN "revision_instructions" text;--> statement-breakpoint
ALTER TABLE "materi_folders" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "materi_content_versions" ADD CONSTRAINT "materi_content_versions_content_id_materi_contents_content_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_content_versions" ADD CONSTRAINT "materi_content_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "materi_content_versions_content_number_uq" ON "materi_content_versions" USING btree ("content_id","version_number");--> statement-breakpoint
CREATE INDEX "materi_content_versions_content_created_idx" ON "materi_content_versions" USING btree ("content_id","created_at");--> statement-breakpoint
ALTER TABLE "materi_contents" ADD CONSTRAINT "materi_contents_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_revision_source_content_id_materi_contents_content_id_fk" FOREIGN KEY ("revision_source_content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_revision_target_content_id_materi_contents_content_id_fk" FOREIGN KEY ("revision_target_content_id") REFERENCES "public"."materi_contents"("content_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_folders" ADD CONSTRAINT "materi_folders_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_depth_chk" CHECK ("materi_drafts"."depth" in ('basic', 'intermediate', 'deep'));--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_revision_scope_chk" CHECK ("materi_drafts"."revision_scope" is null or "materi_drafts"."revision_scope" in ('whole', 'section'));--> statement-breakpoint
ALTER TABLE "materi_drafts" ADD CONSTRAINT "materi_drafts_revision_target_chk" CHECK ("materi_drafts"."revision_target_content_id" is null or "materi_drafts"."revision_target_content_id" = "materi_drafts"."revision_source_content_id");