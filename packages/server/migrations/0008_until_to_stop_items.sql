-- Stopping rules (CHANGELOG.md): when a unit is done because coders agree is a "Stop this unit" item in the design.
-- Finished codings keep no agreement answers. Data step 0008_until_to_stop_items turns "until coders agree" into stop items.
ALTER TABLE "unit_codings" DROP COLUMN "agreement";