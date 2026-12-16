ALTER TABLE "unit_serves" ADD COLUMN "kind" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "unit_serves" ADD CONSTRAINT "unit_serves_kind_check" CHECK ("unit_serves"."kind" IN ('none', 'practice', 'check', 'overlap'));--> statement-breakpoint
-- Gold units are check units
UPDATE "unit_sets" SET "name" = 'check' WHERE "grp" = 'test_set' AND "name" = 'gold';--> statement-breakpoint
UPDATE "coder_sessions" SET "ended" = ("ended" - 'gold') || jsonb_build_object('check', "ended"->'gold') WHERE "ended" ? 'gold';--> statement-breakpoint
-- What each served unit was: its deployed test set (the best that is known of units served before)
UPDATE "unit_serves" v SET "kind" = s."name"
  FROM "unit_sets" s JOIN "unit_set_members" m ON m."set_id" = s."id"
  WHERE s."study_id" = v."study_id" AND s."live" AND s."grp" = 'test_set' AND m."unit_id" = v."unit_id"
    AND s."name" IN ('practice', 'check', 'overlap');
