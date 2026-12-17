CREATE TABLE "connection_notes" (
	"user_id" integer NOT NULL,
	"other_id" integer NOT NULL,
	"tags" text[] NOT NULL,
	CONSTRAINT "connection_notes_pkey" PRIMARY KEY("user_id","other_id")
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"user_a" integer NOT NULL,
	"user_b" integer NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connections_pkey" PRIMARY KEY("user_a","user_b"),
	CONSTRAINT "connections_order_check" CHECK ("connections"."user_a" < "connections"."user_b")
);
--> statement-breakpoint
CREATE TABLE "coder_deletion_requests" (
	"study_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coder_deletion_requests_pkey" PRIMARY KEY("study_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "details_shown" text DEFAULT 'shared' NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "contact_user_id" integer;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "show_contact" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "joined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "left_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connection_notes" ADD CONSTRAINT "connection_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_notes" ADD CONSTRAINT "connection_notes_other_id_users_id_fk" FOREIGN KEY ("other_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_user_a_users_id_fk" FOREIGN KEY ("user_a") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_user_b_users_id_fk" FOREIGN KEY ("user_b") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coder_deletion_requests" ADD CONSTRAINT "coder_deletion_requests_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coder_deletion_requests" ADD CONSTRAINT "coder_deletion_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connections_user_b" ON "connections" USING btree ("user_b");--> statement-breakpoint
CREATE INDEX "coder_deletion_requests_user" ON "coder_deletion_requests" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_contact_user_id_users_id_fk" FOREIGN KEY ("contact_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_details_shown_check" CHECK ("users"."details_shown" IN ('shared', 'always'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_joined_check" CHECK (("coders"."joined_at" IS NULL OR "coders"."joined_by" IN ('invited', 'signed_up')) AND ("coders"."left_at" IS NULL OR "coders"."joined_at" IS NOT NULL));
--> statement-breakpoint
-- A team's coder with a session joined when it started (joining on the join screen is new)
UPDATE "coders" c SET "joined_at" = (
    SELECT min(s."created") FROM "coder_sessions" s WHERE s."study_id" = c."study_id" AND s."coder" = c."coder")
  WHERE c."joined_by" IN ('invited', 'signed_up')
    AND EXISTS (SELECT 1 FROM "coder_sessions" s WHERE s."study_id" = c."study_id" AND s."coder" = c."coder");--> statement-breakpoint
-- The contact person: the user with a role whose address was the contact address, else the creator if they have a
-- role, else the first ADMIN (else the first user with a role); a crowd shows them where there was an address
UPDATE "studies" s SET
  "contact_user_id" = coalesce(
    (SELECT r."user_id" FROM "roles" r JOIN "users" u ON u."id" = r."user_id"
      WHERE r."study_id" = s."id" AND r."email_domain" IS NULL AND u."email" = lower(trim(s."contact_email"))
      ORDER BY u."registered_at" IS NOT NULL DESC, r."id" LIMIT 1),
    (SELECT r."user_id" FROM "roles" r WHERE r."study_id" = s."id" AND r."email_domain" IS NULL AND r."user_id" = s."owner_id"),
    (SELECT r."user_id" FROM "roles" r WHERE r."study_id" = s."id" AND r."email_domain" IS NULL AND r."user_id" IS NOT NULL
      ORDER BY r."role" = 'ADMIN' DESC, r."granted_at", r."id" LIMIT 1)),
  "show_contact" = s."contact_email" IS NOT NULL;--> statement-breakpoint
-- Connections: per study, its users with a role with each other and with its team's coders who joined (registered
-- users; not a role the safeguards turned off, as roleApplies in db/sql.ts)
INSERT INTO "connections" ("user_a", "user_b")
  WITH people AS (
    SELECT r."study_id", r."user_id", true AS researcher FROM "roles" r JOIN "users" u ON u."id" = r."user_id"
      WHERE r."study_id" IS NOT NULL AND r."email_domain" IS NULL
        AND NOT coalesce(r."granted_at" < u."reactivated_at" AND NOT u."has_mfa", false)
        AND NOT coalesce(u."registered_at" > r."granted_at" + interval '3 months', false)
    UNION SELECT c."study_id", c."user_id", false FROM "coders" c WHERE c."joined_at" IS NOT NULL AND c."user_id" IS NOT NULL
  ), registered AS (
    SELECT p.* FROM people p JOIN "users" u ON u."id" = p."user_id" WHERE u."registered_at" IS NOT NULL
  )
  SELECT DISTINCT a."user_id", b."user_id" FROM registered a
    JOIN registered b ON b."study_id" = a."study_id" AND a."user_id" < b."user_id" AND (a.researcher OR b.researcher)
  ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "contact_email";
