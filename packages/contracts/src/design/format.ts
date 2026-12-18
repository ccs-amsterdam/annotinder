import { z } from "zod";

// The design format's version, apart from version.ts so the design schemas can
// use it without importing what version.ts builds from them.

/**
 * The design file's format (`formatVersion`): bumped on a breaking change to
 * the design schema, so a viewer knows whether it can read a file. Older
 * files open in the viewer of the release they name; a design of an older
 * format that comes in (a design file, a recipe, the design API) is
 * converted (upgrade.ts). 2: coders' random ids (AnnoTinder 0.10). 3: no
 * responsive layouts (AnnoTinder 0.11). 4: an experiment's URL parameter
 * sets the condition instead of a draw, it isn't a way of drawing. 5: a
 * gold check's health has its own end (message and redirect) instead of
 * naming an end item. 6: the design is a list of blocks (coder blocks and
 * unit loops); Random groups link groups to condition sets; practice units
 * go before the coding units by default. 7: a unit block can have “Stop
 * this unit” items, which take the place of the study's "until coders
 * agree" (the server's data step `0008_until_to_stop_items`). 8: Random
 * groups never select units: those that linked groups to condition sets
 * are group sets of the units, read as `$coder.groups.<name>` (the
 * server's data step `0012_group_sets`). 9: the coder's pseudo-ID is
 * `$session.pseudo_id`. 10: a stop item says for whom it stops the unit
 * (`scope.for`: everyone, group, me; was `scope.groups`); Random groups can
 * be in a unit block. 11: check units (were gold units); a practice or
 * check question names the column of its right answer, and a practice
 * question's message is a template (were the columns `answer_<question>`
 * and `feedback_<question>`). 12: sets are no unit fields (types `set`,
 * `test_set` and `group` go): every unit field is data. 13: URL parameters
 * are design variables, `$var.<name>` (were `$session.<name>`). 14: “End
 * here” goes only in “If/else branch” (not directly in a block with a
 * condition); a stop item's scope defaults to the coder's group and every
 * unit block (were everyone and this unit block); a branch's
 * `elseChildren` may be empty (an otherwise part with no items yet).
 */
export const DESIGN_FORMAT_VERSION = 14;

/**
 * The format of a design someone sends (a design version, a recipe): left
 * out, the current one; never a newer one than this server knows.
 */
export const WrittenDesignFormatSchema = z
  .number()
  .int()
  .positive()
  .max(
    DESIGN_FORMAT_VERSION,
    `This server knows design format ${DESIGN_FORMAT_VERSION} and older: update it for a newer design`,
  )
  .optional();
