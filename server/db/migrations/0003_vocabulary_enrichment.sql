ALTER TABLE "vocabularies" DROP CONSTRAINT "vocabularies_pos_chk";--> statement-breakpoint
ALTER TABLE "vocabularies" ALTER COLUMN "part_of_speech" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vocabularies" ALTER COLUMN "definition" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vocabularies" ADD COLUMN "translation_id" text;--> statement-breakpoint
ALTER TABLE "vocabularies" ADD COLUMN "example_translation" text;--> statement-breakpoint
ALTER TABLE "vocabularies" ADD COLUMN "enrichment_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "vocabularies" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vocabularies" ADD COLUMN "enrichment_model" text;--> statement-breakpoint
ALTER TABLE "vocabularies" ADD COLUMN "enrichment_error" text;--> statement-breakpoint
UPDATE "vocabularies" SET "enrichment_status" = 'completed' WHERE coalesce(btrim("definition"), '') <> '';--> statement-breakpoint
CREATE INDEX "vocabularies_enrichment_status_idx" ON "vocabularies" USING btree ("enrichment_status");--> statement-breakpoint
ALTER TABLE "vocabularies" ADD CONSTRAINT "vocabularies_enrichment_status_chk" CHECK ("vocabularies"."enrichment_status" in ('pending', 'processing', 'completed', 'failed'));--> statement-breakpoint
ALTER TABLE "vocabularies" ADD CONSTRAINT "vocabularies_pos_chk" CHECK ("vocabularies"."part_of_speech" is null or "vocabularies"."part_of_speech" in ('VERB', 'NOUN', 'ADJ', 'ADV', 'PREP', 'CONJ', 'PRON', 'DET', 'INTERJ', 'PHRASE'));