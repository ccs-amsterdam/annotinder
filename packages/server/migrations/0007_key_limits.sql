ALTER TABLE "api_keys" ADD COLUMN "study_ids" integer[];--> statement-breakpoint
ALTER TABLE "oauth_requests" ADD COLUMN "study_ids" integer[];--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "key_scopes" text[] DEFAULT ARRAY['studies:read', 'studies:write', 'studies:deploy', 'results:read', 'coders:details']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "ai_results_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "ai_results_consent_by" integer;--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_ai_results_consent_by_users_id_fk" FOREIGN KEY ("ai_results_consent_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;