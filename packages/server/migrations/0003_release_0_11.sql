-- From 0.10 to 0.11 (CHANGELOG.md). Data steps (src/db/dataSteps.ts) and design
-- upgrades (src/db/upgrade.ts) run after it, in TypeScript.
-- A server that came from 0.9.0 has coder_kind NOT NULL DEFAULT 'crowd' (its 0000_init said so)
ALTER TABLE "studies" ALTER COLUMN "coder_kind" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ALTER COLUMN "coder_kind" DROP DEFAULT;--> statement-breakpoint
CREATE TABLE "data_steps" (
	"name" text PRIMARY KEY NOT NULL,
	"applied" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "design_versions" ALTER COLUMN "format_version" DROP DEFAULT;--> statement-breakpoint
-- Live personal links (a coder's own, not revoked): migration 0015 makes each its coder's claim link
CREATE TABLE "personal_links" AS SELECT DISTINCT ON ("study_id", "params"->>'coder') "study_id", "params"->>'coder' AS "coder", "secret"
  FROM "links" WHERE "params" ? 'coder' AND "retired_at" IS NULL AND "revoked_at" IS NULL
  ORDER BY "study_id", "params"->>'coder', "id" DESC;--> statement-breakpoint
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
ALTER TABLE "coders" DROP CONSTRAINT "coders_expert_check";--> statement-breakpoint
DROP INDEX "coders_name_lower";--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_expert_check" CHECK ("coders"."kind" <> 'expert' OR "coders"."participant_id" IS NULL);--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "coder_signup" jsonb DEFAULT '{"open":false,"emailDomain":null,"maxCoders":null}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "crowd" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE TABLE "recruiter_pages" (
	"study_id" integer PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "studies" ALTER COLUMN "reopen_minutes" SET DEFAULT 180;--> statement-breakpoint
ALTER TABLE "recruiter_pages" ADD CONSTRAINT "recruiter_pages_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;
