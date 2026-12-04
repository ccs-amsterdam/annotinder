-- From 0.9.0 to 0.10.0 in one migration (CHANGELOG.md). The schema: logins'
-- details, coders' random ids, pseudonyms, names and participant ids, OAuth
-- clients and API keys' scopes, limits and audience, who deployed, the study
-- history and key usage, one role per target, studies' key scopes and AI
-- policy. Between it, the conversion of what a 0.9.0 database (or a study
-- export from 0.9.0) holds, where each step needs it.
CREATE TABLE "api_key_usage" (
	"key_id" integer NOT NULL,
	"day" date NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	"writes" integer DEFAULT 0 NOT NULL,
	"last_address" text,
	CONSTRAINT "api_key_usage_pkey" PRIMARY KEY("key_id","day")
);
--> statement-breakpoint
CREATE TABLE "oauth_clients" (
	"client_id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"uri" text,
	"redirect_uris" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"fetched_at" timestamp with time zone,
	CONSTRAINT "oauth_clients_kind" CHECK ("oauth_clients"."kind" IN ('metadata', 'registered'))
);
--> statement-breakpoint
CREATE TABLE "oauth_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"scopes" text[] NOT NULL,
	"state" text,
	"resource" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	"user_id" integer,
	"lifetime_days" integer,
	"code_hash" text,
	"code_expires" timestamp with time zone,
	"used_at" timestamp with time zone,
	"api_key_id" integer,
	"study_ids" integer[],
	CONSTRAINT "oauth_requests_code_hash_key" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "study_ai_consents" (
	"study_id" integer NOT NULL,
	"setting" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" integer,
	CONSTRAINT "study_ai_consents_study_id_setting_pk" PRIMARY KEY("study_id","setting"),
	CONSTRAINT "study_ai_consents_setting_check" CHECK ("study_ai_consents"."setting" IN ('deploy', 'units', 'results'))
);
--> statement-breakpoint
CREATE TABLE "study_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "study_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"study_id" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" integer,
	"via" text NOT NULL,
	"api_key_id" integer,
	"what" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "study_changes_via_check" CHECK ("study_changes"."via" IN ('web', 'key', 'mcp'))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "last_active_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "step_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "id_token" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "refresh_token" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "checked_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "device" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN "expires";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "security_log" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD COLUMN "deployed_by" integer;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD COLUMN "deployed_via" text;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD COLUMN "api_key_id" integer;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "scopes" text[] DEFAULT ARRAY['studies:read', 'studies:write', 'studies:deploy', 'results:read']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "study_ids" integer[];--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "audience" text DEFAULT 'api' NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "key_scopes" text[] DEFAULT ARRAY['studies:read', 'studies:write', 'studies:deploy', 'units:read', 'results:read', 'coders:details']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "ai_level" text DEFAULT 'design' NOT NULL;--> statement-breakpoint
ALTER TABLE "studies" ADD COLUMN "ai_data" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
-- Coders get random ids, pseudonyms, and their names, email addresses and
-- participant ids as columns of their own (docs/coder-identity.md §2).
-- Existing coders keep their id; it becomes an expert coder's name, a
-- crowd's coder's participant id. Every crowd session gets a coder.
DROP INDEX "coders_coder_lower";--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "pseudonym" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "participant_id" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session_deletions" ADD COLUMN "participant_id" text;--> statement-breakpoint
ALTER TABLE "session_deletions" ADD COLUMN "participant_id_hash" text;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "participant_id" text;--> statement-breakpoint
UPDATE "transfers" SET "participant_id" = "coder";--> statement-breakpoint
ALTER TABLE "transfers" DROP COLUMN "coder";--> statement-breakpoint
-- The deletion log of a crowd: the logged coder was the participant id (an
-- address-like one was logged as its hash, `sha256:...`, and stays so)
UPDATE "session_deletions" d SET "participant_id" = d."coder"
FROM "studies" s
WHERE s."id" = d."study_id" AND s."coder_kind" = 'crowd' AND d."coder" IS NOT NULL AND d."coder" NOT LIKE 'sha256:%';--> statement-breakpoint
UPDATE "coders" SET "name" = "coder" WHERE "kind" = 'expert';--> statement-breakpoint
UPDATE "coders" SET "participant_id" = "coder" WHERE "kind" = 'crowd';--> statement-breakpoint
-- A session without a coder (a crowd's, without a participant id) gets a new coder with a random id
DO $$
DECLARE
  s record;
  new_id text;
BEGIN
  FOR s IN SELECT cs.id, cs.study_id, cs.created FROM coder_sessions cs WHERE cs.coder IS NULL ORDER BY cs.id LOOP
    LOOP
      SELECT string_agg(substr('23456789abcdefghijkmnpqrstuvwxyz', 1 + floor(random() * 32)::int, 1), '')
        INTO new_id FROM generate_series(1, 8);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM coders c WHERE c.study_id = s.study_id AND c.coder = new_id);
    END LOOP;
    INSERT INTO coders (study_id, coder, kind, created) VALUES (s.study_id, new_id, 'crowd', s.created);
    UPDATE coder_sessions SET coder = new_id, session = session || jsonb_build_object('coder', new_id) WHERE coder_sessions.id = s.id;
  END LOOP;
END $$;--> statement-breakpoint
-- Pseudonyms: per study, the coders in the order they were made take the
-- combinations of the word lists (shared/pseudonyms.ts) in a scrambled
-- order (7919 has no factor in common with 40 * 15 * 60 = 36000), with a
-- number after the first 36000.
WITH words AS (
  SELECT
    ARRAY['bold','brave','bright','busy','calm','cool','crisp','eager','early','fair',
      'fast','fresh','gentle','glad','grand','happy','jolly','keen','kind','light',
      'little','lucky','merry','mild','neat','noble','old','proud','quick','quiet',
      'round','shy','small','snowy','spotted','steady','striped','sunny','swift','young'] AS adjectives,
    ARRAY['amber','black','blue','brown','coral','gold','green','grey',
      'jade','lilac','olive','pink','red','silver','white'] AS colours,
    ARRAY['ant','badger','bat','bear','beaver','bee','bison','crab','crane','crow',
      'deer','dolphin','dove','duck','eagle','elk','falcon','finch','fox','frog',
      'gecko','goat','goose','gull','hare','hawk','heron','horse','ibis','koala',
      'lark','lemur','lion','llama','lynx','moose','moth','newt','otter','owl',
      'panda','puffin','quail','raven','robin','salmon','seal','shark','snail','sparrow',
      'squid','swan','tiger','trout','turtle','whale','wolf','wren','yak','zebra'] AS animals
),
numbered AS (
  SELECT study_id, coder, row_number() OVER (PARTITION BY study_id ORDER BY created, coder) - 1 AS n FROM coders
),
named AS (
  SELECT study_id, coder, n, (n * 7919) % 36000 AS k FROM numbered
)
UPDATE coders c SET pseudonym =
  w.adjectives[1 + named.k % 40] || ' ' || w.colours[1 + (named.k / 40) % 15] || ' ' || w.animals[1 + named.k / 600]
  || CASE WHEN named.n >= 36000 THEN ' ' || (named.n / 36000 + 1)::text ELSE '' END
FROM named, words w
WHERE c.study_id = named.study_id AND c.coder = named.coder;--> statement-breakpoint
ALTER TABLE "coders" ALTER COLUMN "pseudonym" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "coder_sessions" ALTER COLUMN "coder" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "coders" DROP CONSTRAINT "coders_id_key";--> statement-breakpoint
ALTER TABLE "coders" DROP COLUMN "id";--> statement-breakpoint
-- An expert coder's address is confirmed when they first signed in with it
-- where the study requires sign-in: the earliest session of theirs with
-- that address, in a study whose deployed design has coders sign in
UPDATE "coders" c SET "email_verified_at" = signed.first
FROM (
  SELECT cs."study_id", cs."coder", min(cs."created") AS first
  FROM "coder_sessions" cs
  JOIN "coders" k ON k."study_id" = cs."study_id" AND k."coder" = cs."coder"
  JOIN "deployments" d ON d."study_id" = cs."study_id"
  JOIN "design_versions" v ON v."id" = d."design_version_id"
  WHERE v."session"->'invite'->>'mode' = 'coders' AND v."session"->'invite'->>'link' = 'login'
    AND lower(cs."email") = lower(k."email")
  GROUP BY cs."study_id", cs."coder"
) signed
WHERE c."study_id" = signed."study_id" AND c."coder" = signed."coder" AND c."kind" = 'expert';--> statement-breakpoint
-- Designs (as contracts design/upgrade.ts does for designs from outside):
-- `coder_name`, `participant_id`, `email` and `pseudonym` are built-in
-- session values now. A URL parameter with such a name gets `_param` after
-- it (more if that is taken), keeping its key in links (`param`); the
-- references to it, experiments drawn from it, the study's redirect URLs and
-- the values sessions have under it follow.
DO $$
DECLARE
  v record;
  p jsonb;
  params jsonb;
  taken text[];
  renames jsonb;
  old_name text;
  new_name text;
  items_text text;
  session_text text;
BEGIN
  FOR v IN
    SELECT dv.id, dv.study_id, dv.items, dv.session FROM design_versions dv
    WHERE jsonb_typeof(dv.session->'urlParams') = 'array'
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(dv.session->'urlParams') e
        WHERE e->>'name' IN ('coder_name', 'participant_id', 'email', 'pseudonym')
      )
  LOOP
    taken := ARRAY(SELECT e->>'name' FROM jsonb_array_elements(v.session->'urlParams') e);
    params := '[]'::jsonb;
    renames := '{}'::jsonb;
    FOR p IN SELECT e FROM jsonb_array_elements(v.session->'urlParams') e LOOP
      old_name := p->>'name';
      IF old_name IN ('coder_name', 'participant_id', 'email', 'pseudonym') THEN
        new_name := old_name || '_param';
        WHILE new_name = ANY(taken) LOOP
          new_name := new_name || '_param';
        END LOOP;
        taken := taken || new_name;
        p := jsonb_set(p, '{name}', to_jsonb(new_name));
        IF NOT p ? 'param' THEN
          p := p || jsonb_build_object('param', old_name);
        END IF;
        renames := renames || jsonb_build_object(old_name, new_name);
      END IF;
      params := params || jsonb_build_array(p);
    END LOOP;
    items_text := v.items::text;
    session_text := jsonb_set(v.session, '{urlParams}', params)::text;
    FOR old_name, new_name IN SELECT key, value #>> '{}' FROM jsonb_each(renames) LOOP
      items_text := regexp_replace(items_text, '\$session\.' || old_name || '(?![A-Za-z0-9_])', '$session.' || new_name, 'g');
      items_text := replace(items_text, '"param": "' || old_name || '"', '"param": "' || new_name || '"');
      session_text := regexp_replace(session_text, '\$session\.' || old_name || '(?![A-Za-z0-9_])', '$session.' || new_name, 'g');
      UPDATE studies SET redirect_urls = regexp_replace(
        redirect_urls::text, '\$session\.' || old_name || '(?![A-Za-z0-9_])', '$session.' || new_name, 'g')::jsonb
      WHERE id = v.study_id;
      UPDATE coder_sessions SET session = (session - old_name) || jsonb_build_object(new_name, session->old_name)
      WHERE study_id = v.study_id AND session ? old_name;
    END LOOP;
    UPDATE design_versions SET items = items_text::jsonb, session = session_text::jsonb WHERE id = v.id;
  END LOOP;
END $$;--> statement-breakpoint
-- The participant id's URL parameter is `participantParam` (was
-- `coderParam`), and in a crowd's designs `$session.coder` (then the id
-- from the link, or nobody) is now `$session.participant_id`:
-- `$session.coder` is the coder's random id.
UPDATE "studies" SET "redirect_urls" =
  regexp_replace("redirect_urls"::text, '\$session\.coder(?![A-Za-z0-9_])', '$session.participant_id', 'g')::jsonb
WHERE "id" IN (SELECT "study_id" FROM "design_versions" WHERE "session"->'invite'->>'mode' = 'crowd');--> statement-breakpoint
UPDATE "design_versions" SET
  "items" = regexp_replace("items"::text, '\$session\.coder(?![A-Za-z0-9_])', '$session.participant_id', 'g')::jsonb,
  "session" = regexp_replace("session"::text, '\$session\.coder(?![A-Za-z0-9_])', '$session.participant_id', 'g')::jsonb
WHERE "session"->'invite'->>'mode' = 'crowd';--> statement-breakpoint
UPDATE "design_versions" SET "session" = jsonb_set(
  "session" #- '{invite,coderParam}',
  '{invite,participantParam}',
  "session"->'invite'->'coderParam'
)
WHERE "session"->'invite' ? 'coderParam';--> statement-breakpoint
-- Their items are in design format 2 now (contracts DESIGN_FORMAT_VERSION)
UPDATE "design_versions" SET "format_version" = 2;--> statement-breakpoint
ALTER TABLE "design_versions" ALTER COLUMN "format_version" SET DEFAULT 2;--> statement-breakpoint
-- Keys from before could do all there was: they keep their scopes, with
-- units:read (unit texts, which results:read covered) and studies:create
-- (which studies:write covered). None came through OAuth: their audience is the API
UPDATE "api_keys" SET "scopes" = ARRAY['studies:read', 'studies:write', 'studies:deploy', 'results:read', 'units:read', 'studies:create'];--> statement-breakpoint
-- Studies let keys do all there was, and read unit texts. Their AI policy is
-- the default (AI can design and manage, read no data: `ai_level` 'design',
-- `ai_data` empty): no study had an AI consent yet
UPDATE "studies" SET "key_scopes" = ARRAY['studies:read', 'studies:write', 'studies:deploy', 'results:read', 'coders:details', 'units:read'];--> statement-breakpoint
-- One role per target (study or server; user, domain or everyone): domains lowercase, and of rows for the same target
-- (only possible for a domain or everyone on a study) the oldest stays
UPDATE "roles" SET "email_domain" = lower("email_domain") WHERE "email_domain" <> lower("email_domain");--> statement-breakpoint
DELETE FROM "roles" r USING "roles" o
WHERE r."study_id" IS NOT DISTINCT FROM o."study_id" AND r."user_id" IS NOT DISTINCT FROM o."user_id"
  AND r."email_domain" IS NOT DISTINCT FROM o."email_domain" AND (o."granted_at", o."id") < (r."granted_at", r."id");--> statement-breakpoint
DROP INDEX "roles_user_server";--> statement-breakpoint
DROP INDEX "roles_user_study";--> statement-breakpoint
DROP INDEX "roles_domain_server";--> statement-breakpoint
DROP INDEX "roles_everyone_server";--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_one_per_target" UNIQUE NULLS NOT DISTINCT("study_id","user_id","email_domain");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_email_domain_lower_check" CHECK ("roles"."email_domain" = lower("roles"."email_domain"));--> statement-breakpoint
ALTER TABLE "api_key_usage" ADD CONSTRAINT "api_key_usage_key_id_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_requests" ADD CONSTRAINT "oauth_requests_client_id_oauth_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_requests" ADD CONSTRAINT "oauth_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_requests" ADD CONSTRAINT "oauth_requests_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_client_id_oauth_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("client_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_audience_check" CHECK ("api_keys"."audience" IN ('api', 'mcp'));--> statement-breakpoint
ALTER TABLE "study_ai_consents" ADD CONSTRAINT "study_ai_consents_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_ai_consents" ADD CONSTRAINT "study_ai_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_changes" ADD CONSTRAINT "study_changes_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_changes" ADD CONSTRAINT "study_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_changes" ADD CONSTRAINT "study_changes_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD CONSTRAINT "deployment_versions_deployed_by_users_id_fk" FOREIGN KEY ("deployed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD CONSTRAINT "deployment_versions_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployment_versions" ADD CONSTRAINT "deployment_versions_deployed_via_check" CHECK ("deployment_versions"."deployed_via" IN ('web', 'key', 'mcp'));--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_ai_level_check" CHECK ("studies"."ai_level" IN ('none', 'design', 'deploy'));--> statement-breakpoint
ALTER TABLE "studies" ADD CONSTRAINT "studies_ai_data_check" CHECK ("studies"."ai_data" <@ ARRAY['results', 'units']::text[] AND ("studies"."ai_level" <> 'none' OR "studies"."ai_data" = '{}'));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_expert_check" CHECK ("coders"."kind" <> 'expert' OR ("coders"."name" IS NOT NULL AND "coders"."participant_id" IS NULL));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_crowd_check" CHECK ("coders"."kind" <> 'crowd' OR ("coders"."name" IS NULL AND "coders"."email" IS NULL));--> statement-breakpoint
CREATE INDEX "api_key_usage_day" ON "api_key_usage" USING btree ("day");--> statement-breakpoint
CREATE INDEX "study_changes_study" ON "study_changes" USING btree ("study_id","at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "coders_name_lower" ON "coders" USING btree ("study_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "coders_participant_id_lower" ON "coders" USING btree ("study_id",lower("participant_id"));--> statement-breakpoint
CREATE UNIQUE INDEX "coders_pseudonym_lower" ON "coders" USING btree ("study_id",lower("pseudonym"));--> statement-breakpoint
CREATE INDEX "coders_created" ON "coders" USING btree ("study_id","created","coder");--> statement-breakpoint
CREATE INDEX "admin_log_at" ON "admin_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "security_log_at" ON "security_log" USING btree ("at");