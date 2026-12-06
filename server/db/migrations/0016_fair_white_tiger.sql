ALTER TABLE "fundamental_question_packages" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "fundamental_question_packages" ALTER COLUMN "created_at" SET NOT NULL;