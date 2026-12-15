ALTER TABLE "coders" RENAME COLUMN "pseudonym" TO "pseudo_id";--> statement-breakpoint
DROP INDEX "coders_pseudonym_lower";--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "url_details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "coders_pseudo_id_lower" ON "coders" USING btree ("study_id",lower("pseudo_id"));