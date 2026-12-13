-- How coders get units, one way or Mixed (CHANGELOG.md): a link has the way of getting units of the coders it
-- makes. Data step 0006_mixed_distribution gives links their study's way, and makes studies Mixed whose coders
-- have different ways.
ALTER TABLE "links" ADD COLUMN "distribution" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_distribution_check" CHECK ("links"."distribution" IN ('all', 'own', 'divided'));
