-- A study's Coders page is set up once a distribution is saved (NULL: not yet). The studies before count as set up.
UPDATE "studies" SET "distribution" = CASE "kind" WHEN 'team' THEN '{"mode":"own"}'::jsonb ELSE '{"mode":"all"}'::jsonb END
  WHERE "distribution" IS NULL;
