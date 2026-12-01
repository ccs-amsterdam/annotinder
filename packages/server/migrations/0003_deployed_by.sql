ALTER TABLE "deployment_versions" ADD COLUMN "deployed_by" integer;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD COLUMN "deployed_via" text;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD COLUMN "api_key_id" integer;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD CONSTRAINT "deployment_versions_deployed_by_users_id_fk" FOREIGN KEY ("deployed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD CONSTRAINT "deployment_versions_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD CONSTRAINT "deployment_versions_deployed_via_check" CHECK ("deployment_versions"."deployed_via" IN ('session', 'key', 'mcp', 'dev'));