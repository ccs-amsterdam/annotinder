CREATE TABLE "study_ai_consents" (
	"study_id" integer NOT NULL,
	"level" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" integer,
	CONSTRAINT "study_ai_consents_study_id_level_pk" PRIMARY KEY("study_id","level"),
	CONSTRAINT "study_ai_consents_level_check" CHECK ("study_ai_consents"."level" IN ('deploy', 'units', 'results'))
);
--> statement-breakpoint
ALTER TABLE "studies" DROP CONSTRAINT "studies_ai_results_consent_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "studies" ALTER COLUMN "key_scopes" SET DEFAULT ARRAY['studies:read', 'studies:write', 'studies:deploy', 'units:read', 'results:read', 'coders:details']::text[];--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "audience" text DEFAULT 'api' NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "ai_scopes" text[] DEFAULT ARRAY['studies:read', 'studies:write']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "study_ai_consents" ADD CONSTRAINT "study_ai_consents_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_ai_consents" ADD CONSTRAINT "study_ai_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Keys made through OAuth so far were all for the MCP endpoint
UPDATE "api_keys" SET "audience" = 'mcp' WHERE "client_id" IS NOT NULL;--> statement-breakpoint
-- results:read covered unit texts until units:read: keys and studies that had it keep reading them
UPDATE "api_keys" SET "scopes" = array_append("scopes", 'units:read')
  WHERE 'results:read' = ANY("scopes") AND NOT 'units:read' = ANY("scopes");--> statement-breakpoint
-- studies:write covered creating studies until studies:create (but not for keys limited to studies)
UPDATE "api_keys" SET "scopes" = array_append("scopes", 'studies:create')
  WHERE 'studies:write' = ANY("scopes") AND NOT 'studies:create' = ANY("scopes") AND "study_ids" IS NULL;--> statement-breakpoint
UPDATE "studies" SET "key_scopes" = array_append("key_scopes", 'units:read')
  WHERE 'results:read' = ANY("key_scopes") AND NOT 'units:read' = ANY("key_scopes");--> statement-breakpoint
-- The AI policy, in levels: designing and managing where the study let keys read and write (else no
-- AI); the one AI consent (units, answers and coders) becomes the levels for units and answers, with
-- its record, where keys could use them. Deploying by AI needs its own consent now: no study has it yet
UPDATE "studies" SET "ai_scopes" = CASE
  WHEN 'studies:read' = ANY("key_scopes") AND 'studies:write' = ANY("key_scopes") THEN ARRAY(
    SELECT s FROM unnest(ARRAY['studies:read', 'studies:write', 'units:read', 'results:read']) s
    WHERE s = ANY("key_scopes") AND (s NOT IN ('units:read', 'results:read') OR "ai_results_consent_at" IS NOT NULL)
  )
  ELSE ARRAY[]::text[] END;--> statement-breakpoint
INSERT INTO "study_ai_consents" ("study_id", "level", "at", "user_id")
  SELECT "id", l.level, "ai_results_consent_at", "ai_results_consent_by"
  FROM "studies", (VALUES ('units'), ('results')) l(level)
  WHERE "ai_results_consent_at" IS NOT NULL
    AND (CASE l.level WHEN 'units' THEN 'units:read' ELSE 'results:read' END) = ANY("ai_scopes");--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "ai_results_consent_at";--> statement-breakpoint
ALTER TABLE "studies" DROP COLUMN "ai_results_consent_by";--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_audience_check" CHECK ("api_keys"."audience" IN ('api', 'mcp'));