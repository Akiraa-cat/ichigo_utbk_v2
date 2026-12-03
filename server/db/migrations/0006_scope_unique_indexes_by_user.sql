DROP INDEX "applications_name_lower_uq";--> statement-breakpoint
DROP INDEX "schedule_entries_date_activity_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "applications_user_name_lower_uq" ON "applications" USING btree ("user_id",lower("application_name"));--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_entries_user_date_activity_uq" ON "schedule_entries" USING btree ("user_id","schedule_date","activity_code");