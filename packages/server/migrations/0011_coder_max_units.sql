ALTER TABLE "coders" ADD COLUMN "max_units" integer;--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_max_units_check" CHECK ("coders"."max_units" > 0);