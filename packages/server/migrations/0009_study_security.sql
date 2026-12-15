ALTER TABLE "studies" ADD COLUMN "step_up" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "second_factor" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Studies made before: their sensitive actions keep needing a recent login
UPDATE "studies" SET "step_up" = true;
