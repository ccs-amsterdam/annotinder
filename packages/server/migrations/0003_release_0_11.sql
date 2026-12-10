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
CREATE INDEX "coders_email" ON "coders" USING btree (lower("email")) WHERE "coders"."email" IS NOT NULL;--> statement-breakpoint
DROP TABLE "transfers" CASCADE;--> statement-breakpoint
ALTER TABLE "session_devices" ALTER COLUMN "key_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD COLUMN "continue_key" text;--> statement-breakpoint
ALTER TABLE "session_devices" ADD COLUMN "same_device_as" bigint;--> statement-breakpoint
ALTER TABLE "session_devices" ADD CONSTRAINT "session_devices_same_device_as_fkey" FOREIGN KEY ("same_device_as") REFERENCES "public"."session_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_devices_same_device_as" ON "session_devices" USING btree ("same_device_as") WHERE "session_devices"."same_device_as" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD CONSTRAINT "coder_sessions_continue_key_key" UNIQUE("continue_key");--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD COLUMN "researcher" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "distribution" jsonb;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "distribution" jsonb;--> statement-breakpoint
UPDATE "deployments" d SET "distribution" = CASE WHEN s."coder_kind" = 'crowd' THEN '{"mode":"all"}'::jsonb ELSE '{"mode":"own"}'::jsonb END FROM "studies" s WHERE s."id" = d."study_id";--> statement-breakpoint
ALTER TABLE "deployments" ALTER COLUMN "distribution" SET NOT NULL;--> statement-breakpoint
UPDATE "deployment_versions" SET "changes" = jsonb_set("changes", '{distribution}', 'false') WHERE NOT "changes" ? 'distribution';--> statement-breakpoint
CREATE TABLE "coder_set_owners" (
	"study_id" integer NOT NULL,
	"set_name" text NOT NULL,
	"coder" text NOT NULL,
	"position" integer NOT NULL,
	"assigned" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coder_set_owners_pkey" PRIMARY KEY("study_id","set_name")
);
--> statement-breakpoint
ALTER TABLE "coder_set_owners" ADD CONSTRAINT "coder_set_owners_coder_fkey" FOREIGN KEY ("study_id","coder") REFERENCES "public"."coders"("study_id","coder") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coder_set_owners_coder" ON "coder_set_owners" USING btree ("study_id","coder","position");--> statement-breakpoint
ALTER TABLE "coder_set_owners" ADD CONSTRAINT "coder_set_owners_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "coder_signup" jsonb DEFAULT '{"open":false,"emailDomain":null,"maxCoders":null,"moreSets":false,"idleHours":null}'::jsonb NOT NULL;
