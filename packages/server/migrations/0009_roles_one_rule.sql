-- One role per target (study or server; user, domain or everyone): domains lowercase, and of rows for the same target
-- (only possible for a domain or everyone on a study) the oldest stays
UPDATE "roles" SET "email_domain" = lower("email_domain") WHERE "email_domain" <> lower("email_domain");--> statement-breakpoint
DELETE FROM "roles" r USING "roles" o
WHERE r."study_id" IS NOT DISTINCT FROM o."study_id" AND r."user_id" IS NOT DISTINCT FROM o."user_id"
  AND r."email_domain" IS NOT DISTINCT FROM o."email_domain" AND (o."granted_at", o."id") < (r."granted_at", r."id");--> statement-breakpoint
DROP INDEX "roles_user_server";--> statement-breakpoint
DROP INDEX "roles_user_study";--> statement-breakpoint
DROP INDEX "roles_domain_server";--> statement-breakpoint
DROP INDEX "roles_everyone_server";--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_one_per_target" UNIQUE NULLS NOT DISTINCT("study_id","user_id","email_domain");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_email_domain_lower_check" CHECK ("roles"."email_domain" = lower("roles"."email_domain"));