-- A team or a crowd (CHANGELOG.md): who a study's coders are is fixed when it is made, instead of a join setting;
-- the study has one way of getting units (no Mixed, no way per coder or per link). A study whose coders sign in
-- (as deployed or in the draft, also a 0.10 design's expert coders in its latest or deployed design), or that has
-- coders who sign in, is a team; any other a crowd. The data step 0003_study_settings reads a crowd's participant id and
-- most coders, and the way of getting units, from a 0.10 design.
ALTER TABLE "links" DROP CONSTRAINT "links_distribution_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_distribution_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_joined_by_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_sign_in_check";--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "max_coders" integer;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "participant_param" jsonb;--> statement-breakpoint
UPDATE "studies" s SET "kind" = CASE
  WHEN s."join"->>'signIn' = 'true' THEN 'team'
  WHEN EXISTS (SELECT 1 FROM "deployments" d WHERE d."study_id" = s."id" AND d."join"->>'signIn' = 'true') THEN 'team'
  WHEN EXISTS (SELECT 1 FROM "coders" c WHERE c."study_id" = s."id" AND c."joined_by" IN ('invited', 'signup')) THEN 'team'
  WHEN EXISTS (SELECT 1 FROM "design_versions" v WHERE v."study_id" = s."id" AND v."format_version" < 3
    AND v."session"->'invite'->>'mode' = 'coders'
    AND (v."id" = (SELECT max(l."id") FROM "design_versions" l WHERE l."study_id" = s."id")
      OR v."id" IN (SELECT d."design_version_id" FROM "deployments" d WHERE d."study_id" = s."id"))) THEN 'team'
  ELSE 'crowd' END;--> statement-breakpoint
-- A crowd keeps its link's participant id and most coders (as deployed, else the draft); a team the most coders who
-- signed up
UPDATE "studies" s SET
  "participant_param" = CASE WHEN s."kind" = 'crowd' THEN j."join"->'participantParam' END,
  "max_coders" = CASE WHEN s."kind" = 'crowd' THEN (j."join"->>'maxCoders')::integer
    ELSE (j."join"->'signup'->>'maxCoders')::integer END
FROM (
  SELECT s2."id", COALESCE((SELECT d."join" FROM "deployments" d WHERE d."study_id" = s2."id"), s2."join") AS "join"
  FROM "studies" s2
) j WHERE j."id" = s."id";--> statement-breakpoint
UPDATE "studies" SET "participant_param" = NULL WHERE jsonb_typeof("participant_param") <> 'object';--> statement-breakpoint
-- One way of getting units, of the kind's: a team's assigned or divided, a crowd's all or divided (Mixed: divided where
-- it had the numbers)
UPDATE "studies" s SET "distribution" = CASE
  WHEN s."distribution"->>'mode' = 'mixed' AND s."distribution" ? 'divide' THEN jsonb_build_object('mode', 'divided', 'divide', s."distribution"->'divide')
  WHEN s."distribution"->>'mode' IN ('all', 'mixed') AND s."kind" = 'team' THEN '{"mode":"own"}'::jsonb
  WHEN s."distribution"->>'mode' IN ('own', 'mixed') AND s."kind" = 'crowd' THEN '{"mode":"all"}'::jsonb
  ELSE s."distribution" END
WHERE s."distribution" IS NOT NULL;--> statement-breakpoint
UPDATE "deployments" d SET "distribution" = CASE
  WHEN d."distribution"->>'mode' = 'mixed' AND d."distribution" ? 'divide' THEN jsonb_build_object('mode', 'divided', 'divide', d."distribution"->'divide')
  WHEN d."distribution"->>'mode' IN ('all', 'mixed') AND s."kind" = 'team' THEN '{"mode":"own"}'::jsonb
  WHEN d."distribution"->>'mode' IN ('own', 'mixed') AND s."kind" = 'crowd' THEN '{"mode":"all"}'::jsonb
  ELSE d."distribution" END
FROM "studies" s WHERE s."id" = d."study_id";--> statement-breakpoint
-- A team's coders sign in: those who signed up are coders like the others; those who joined by the link keep their
-- answers, but can't continue
UPDATE "coders" SET "joined_by" = 'invited' WHERE "joined_by" = 'signup';--> statement-breakpoint
UPDATE "coders" c SET "blocked_at" = now() FROM "studies" s
WHERE s."id" = c."study_id" AND s."kind" = 'team' AND c."joined_by" <> 'invited' AND c."blocked_at" IS NULL;--> statement-breakpoint
-- One link per study: the first active one stays
UPDATE "links" l SET "retired_at" = now()
WHERE l."retired_at" IS NULL AND EXISTS (
  SELECT 1 FROM "links" o WHERE o."study_id" = l."study_id" AND o."retired_at" IS NULL AND o."id" < l."id");--> statement-breakpoint
ALTER TABLE "studies" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "deployments" DROP COLUMN "join";--> statement-breakpoint
ALTER TABLE "deployments" DROP COLUMN "divide";--> statement-breakpoint
ALTER TABLE "links" DROP COLUMN "distribution";--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "join";--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "coder_choices";--> statement-breakpoint
ALTER TABLE "coders" DROP COLUMN "distribution";--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_kind_check" CHECK ("studies"."kind" IN ('team', 'crowd'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_joined_by_check" CHECK ("coders"."joined_by" IN ('invited', 'participant_id', 'public'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_sign_in_check" CHECK ("coders"."joined_by" <> 'invited' OR "coders"."participant_id" IS NULL);
