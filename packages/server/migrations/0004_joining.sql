-- How coders join, and each coder's way of getting units (CHANGELOG.md): a study has a join setting
-- instead of a kind of coders, a coder remembers how they joined and how they get units.
ALTER TABLE "studies" DROP CONSTRAINT "studies_coder_kind_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_kind_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_expert_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_crowd_check";--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "join" jsonb;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "divide" jsonb;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "join" jsonb;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "coder_choices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD COLUMN "first_completed" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD COLUMN "condition_sources" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD COLUMN "deletion_key" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "joined_by" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "distribution" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "blocked_at" timestamp with time zone;--> statement-breakpoint
-- A study for expert coders: coders sign in, with sign-up where it was open, and (its default) a set per coder.
-- A study for a crowd: coders join by the link, with its participant id and most coders.
UPDATE "studies" SET "join" = CASE
  WHEN "coder_kind" = 'expert' THEN jsonb_build_object('signIn', true)
    || CASE WHEN "coder_signup"->>'open' = 'true' THEN jsonb_build_object('signup', "coder_signup") ELSE '{}'::jsonb END
  WHEN "coder_kind" = 'crowd' THEN jsonb_build_object('signIn', false) || "crowd"
END;--> statement-breakpoint
UPDATE "studies" SET "distribution" = '{"mode":"own"}'::jsonb WHERE "coder_kind" = 'expert' AND "distribution" IS NULL;--> statement-breakpoint
UPDATE "deployments" d SET "join" = s."join",
  "divide" = CASE WHEN d."distribution"->>'mode' = 'divided' THEN d."distribution"->'divide' END
FROM "studies" s WHERE s."id" = d."study_id";--> statement-breakpoint
-- A coder joined as their kind says, and gets units as the study's deployed distribution says (else its draft)
UPDATE "coders" c SET
  "joined_by" = CASE WHEN c."kind" = 'expert' THEN 'invited' WHEN c."participant_id" IS NOT NULL THEN 'participant_id' ELSE 'public' END,
  "distribution" = COALESCE(
    (SELECT d."distribution"->>'mode' FROM "deployments" d WHERE d."study_id" = c."study_id"),
    (SELECT s."distribution"->>'mode' FROM "studies" s WHERE s."id" = c."study_id"),
    'all');--> statement-breakpoint
ALTER TABLE "coders" ALTER COLUMN "joined_by" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "coders" ALTER COLUMN "distribution" SET NOT NULL;--> statement-breakpoint
UPDATE "coder_sessions" SET "first_completed" = ("ended"->>'at')::timestamptz WHERE "ended"->>'outcome' = 'complete';--> statement-breakpoint
-- A condition the server assigned was drawn (the data step 0004_link_conditions marks the ones a link's URL parameter set)
UPDATE "coder_sessions" s SET "condition_sources" = v."sources"
FROM (
  SELECT "session_id", jsonb_object_agg("variable", 'drawn') AS "sources" FROM "annotation_values"
  WHERE "unit_id" IS NULL AND "retired_at" IS NULL AND "assigned" GROUP BY "session_id"
) v WHERE v."session_id" = s."id";--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "coder_kind";--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "crowd";--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "coder_signup";--> statement-breakpoint
ALTER TABLE "coders" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "coder_sessions" ADD CONSTRAINT "coder_sessions_deletion_key_key" UNIQUE("deletion_key");--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_joined_by_check" CHECK ("coders"."joined_by" IN ('invited', 'signup', 'participant_id', 'public'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_distribution_check" CHECK ("coders"."distribution" IN ('all', 'own', 'divided'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_sign_in_check" CHECK ("coders"."joined_by" NOT IN ('invited', 'signup') OR "coders"."participant_id" IS NULL);--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_link_check" CHECK ("coders"."joined_by" NOT IN ('participant_id', 'public') OR ("coders"."name" IS NULL AND "coders"."email" IS NULL));
