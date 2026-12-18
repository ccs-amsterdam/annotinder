ALTER TABLE "deployments" ADD COLUMN "max_coders" integer;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "participant_param" jsonb;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "self_sign_up" jsonb;--> statement-breakpoint
-- The Coders setup is a draft that deploying applies (the study's): a deployment starts with the study's, so running studies don't change.
UPDATE "deployments" d SET "max_coders" = s."max_coders", "participant_param" = s."participant_param", "self_sign_up" = s."self_sign_up"
  FROM "studies" s WHERE s."id" = d."study_id";
