-- From 0.10 to 0.11 (CHANGELOG.md). Data steps (src/db/dataSteps.ts) and design
-- upgrades (src/db/upgrade.ts) run after it, in TypeScript.
CREATE TABLE "data_steps" (
	"name" text PRIMARY KEY NOT NULL,
	"applied" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "design_versions" ALTER COLUMN "format_version" DROP DEFAULT;--> statement-breakpoint
UPDATE "links" SET "retired_at" = now() WHERE "params" ? 'coder' AND "retired_at" IS NULL;--> statement-breakpoint
DROP INDEX "links_study_key";--> statement-breakpoint
CREATE INDEX "links_study" ON "links" USING btree ("study_id");--> statement-breakpoint
ALTER TABLE "links" DROP COLUMN "params";--> statement-breakpoint
ALTER TABLE "links" DROP COLUMN "link_key";--> statement-breakpoint
CREATE INDEX "coders_email" ON "coders" USING btree (lower("email")) WHERE "coders"."email" IS NOT NULL;
