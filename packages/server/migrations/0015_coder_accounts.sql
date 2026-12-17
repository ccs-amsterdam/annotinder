ALTER TABLE "coders" DROP CONSTRAINT "coders_joined_by_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_sign_in_check";--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_link_check";--> statement-breakpoint
DROP INDEX "coders_email";--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "self_sign_up" jsonb;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "user_id" integer;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "claim_key_hash" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "claim_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "coders_study_user" ON "coders" USING btree ("study_id","user_id");--> statement-breakpoint
CREATE INDEX "coders_user" ON "coders" USING btree ("user_id") WHERE "coders"."user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_claim_key_hash_key" UNIQUE("claim_key_hash");--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_self_sign_up_check" CHECK ("studies"."self_sign_up" IS NULL OR "studies"."kind" = 'team');--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_joined_by_check" CHECK ("coders"."joined_by" IN ('invited', 'signed_up', 'participant_id', 'public'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_sign_in_check" CHECK ("coders"."joined_by" NOT IN ('invited', 'signed_up') OR "coders"."participant_id" IS NULL);--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_link_check" CHECK ("coders"."joined_by" NOT IN ('participant_id', 'public') OR ("coders"."name" IS NULL AND "coders"."email" IS NULL AND "coders"."user_id" IS NULL AND "coders"."claim_key_hash" IS NULL));--> statement-breakpoint
-- A team's coders are linked to the login of their address: its registered user (the most recently active), else its shadow user, made where there is none
INSERT INTO "users" ("email")
  SELECT DISTINCT lower("email") FROM "coders" c
  WHERE c."joined_by" = 'invited' AND c."email" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "users" u WHERE u."email" = lower(c."email"))
  ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "coders" c SET "user_id" = (
    SELECT u."id" FROM "users" u WHERE u."email" = lower(c."email")
    ORDER BY u."registered_at" IS NOT NULL DESC, u."last_login_at" DESC NULLS LAST, u."id" DESC LIMIT 1)
  WHERE c."joined_by" = 'invited' AND c."email" IS NOT NULL;
--> statement-breakpoint
-- A live personal link of a coder linked to no login is their claim link, for 90 days: its secret is the token,
-- kept as its hash only (the link gets a random secret)
WITH "claimed" AS (
  UPDATE "coders" c SET "claim_key_hash" = encode(sha256(convert_to(p."secret", 'UTF8')), 'hex'),
    "claim_expires_at" = now() + interval '90 days'
  FROM "personal_links" p
  WHERE c."study_id" = p."study_id" AND c."coder" = p."coder" AND c."joined_by" = 'invited' AND c."user_id" IS NULL
  RETURNING p."secret")
UPDATE "links" l SET "secret" = replace(gen_random_uuid()::text, '-', '') FROM "claimed" WHERE l."secret" = "claimed"."secret";--> statement-breakpoint
DROP TABLE "personal_links";
