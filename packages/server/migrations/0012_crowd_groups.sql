ALTER TABLE "studies" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "group_balance" text DEFAULT 'each' NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_group_balance_check" CHECK ("studies"."group_balance" IN ('each', 'combinations'));--> statement-breakpoint
-- A crowd's individual links all need the participant id: a link where it was optional is a single link
UPDATE "studies" SET "participant_param" = NULL WHERE "participant_param"->>'optional' = 'true';--> statement-breakpoint
UPDATE "studies" SET "participant_param" = "participant_param" - 'optional' WHERE "participant_param" ? 'optional';
