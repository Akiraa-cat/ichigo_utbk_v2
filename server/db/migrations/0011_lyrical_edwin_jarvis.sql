ALTER TABLE "kata_baku_pairs" ADD COLUMN "group_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "kata_baku_pairs" ADD COLUMN "source_note" text;--> statement-breakpoint
ALTER TABLE "kata_baku_pairs" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
UPDATE "kata_baku_pairs"
SET "group_number" = GREATEST(1, CEIL("sort_order" / 20.0)::integer)
WHERE "archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "kata_baku_pairs_group_sort_idx" ON "kata_baku_pairs" USING btree ("group_number","sort_order");