-- Coders get random ids, pseudonyms, and their names, email addresses and
-- participant ids as columns of their own (docs/coder-identity.md §2).
-- Existing coders keep their id; it becomes an expert coder's name, a
-- crowd's coder's participant id. Every crowd session gets a coder.
DROP INDEX "coders_coder_lower";--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "pseudonym" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "coders" ADD COLUMN "participant_id" text;--> statement-breakpoint
ALTER TABLE "session_deletions" ADD COLUMN "participant_id" text;--> statement-breakpoint
ALTER TABLE "session_deletions" ADD COLUMN "participant_id_hash" text;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "participant_id" text;--> statement-breakpoint
UPDATE "transfers" SET "participant_id" = "coder";--> statement-breakpoint
-- The deletion log of a crowd: the logged coder was the participant id (an
-- address-like one was logged as its hash, `sha256:...`, and stays so)
UPDATE "session_deletions" d SET "participant_id" = d."coder"
FROM "studies" s
WHERE s."id" = d."study_id" AND s."coder_kind" = 'crowd' AND d."coder" IS NOT NULL AND d."coder" NOT LIKE 'sha256:%';--> statement-breakpoint
ALTER TABLE "transfers" DROP COLUMN "coder";--> statement-breakpoint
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
ALTER TABLE "coders" DROP CONSTRAINT "coders_id_key";--> statement-breakpoint
ALTER TABLE "coders" DROP COLUMN "id";--> statement-breakpoint
CREATE UNIQUE INDEX "coders_name_lower" ON "coders" USING btree ("study_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "coders_participant_id_lower" ON "coders" USING btree ("study_id",lower("participant_id"));--> statement-breakpoint
CREATE UNIQUE INDEX "coders_pseudonym_lower" ON "coders" USING btree ("study_id",lower("pseudonym"));--> statement-breakpoint
CREATE INDEX "coders_created" ON "coders" USING btree ("study_id","created","coder");--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_expert_check" CHECK ("coders"."kind" <> 'expert' OR ("coders"."name" IS NOT NULL AND "coders"."participant_id" IS NULL));--> statement-breakpoint
ALTER TABLE "coders" ADD CONSTRAINT "coders_crowd_check" CHECK ("coders"."kind" <> 'crowd' OR ("coders"."name" IS NULL AND "coders"."email" IS NULL));
