-- Deploys count restored units apart from added ones: the deploys before restored none.
UPDATE "deployment_versions" SET "changes" = jsonb_set("changes", '{units,restored}', '0')
  WHERE jsonb_typeof("changes"->'units') = 'object';--> statement-breakpoint
-- A removed unit keeps its draft copy (for Restore): the ones removed before get their latest version's.
INSERT INTO "unit_draft" ("unit_id", "field_id", "value_id")
  SELECT v."unit_id", f."field_id", f."value_id"
  FROM "unit_versions" v JOIN "unit_version_fields" f ON f."version_id" = v."id"
  WHERE v."id" IN (SELECT max(lv."id") FROM "unit_versions" lv JOIN "units" u ON u."id" = lv."unit_id"
      WHERE NOT u."in_draft" GROUP BY lv."unit_id")
    AND NOT EXISTS (SELECT 1 FROM "unit_draft" d WHERE d."unit_id" = v."unit_id");
