ALTER TABLE "activity_types" ALTER COLUMN "activity_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "activity_types" ALTER COLUMN "sort_order" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "activity_types" ALTER COLUMN "sort_order" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "activity_types" ALTER COLUMN "is_active" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "activity_types" ALTER COLUMN "is_active" DROP NOT NULL;