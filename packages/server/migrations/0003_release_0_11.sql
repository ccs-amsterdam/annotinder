-- From 0.10 to 0.11 (CHANGELOG.md). Data steps (src/db/dataSteps.ts) and design
-- upgrades (src/db/upgrade.ts) run after it, in TypeScript.
CREATE TABLE "data_steps" (
	"name" text PRIMARY KEY NOT NULL,
	"applied" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "design_versions" ALTER COLUMN "format_version" DROP DEFAULT;