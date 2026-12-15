import { z } from "zod";
import { ListItemSchema, isReservedName, type ListItem, type UnitData, type UnitDataValue } from "./common.js";
import { TEST_SET, isRoleColumn } from "./sets.js";
import { MEDIA_KINDS, isMediaKind, mediaKindOfUrl, mediaUrl } from "./media.js";

/**
 * A study's unit fields (docs/client.md §7, "Units"): every unit has the
 * same fields, each with a type. The server takes them from the first
 * upload (`fieldsOfUnits`) and checks later uploads against them
 * (`checkUnitData`); deleting all units resets them. Values are stored typed,
 * so `{{$unit.count > 40}}` compares numbers. `null` is an empty value of
 * any type.
 *
 * The columns with a role (sets.ts, docs/architecture.md §6) have a type
 * of their own: `set` for `coder_set` and `part_set` (cells name the sets
 * a unit is in: `anna`, `anna;bob`), `test_set` for `test_set`
 * (`overlap`, `practice` or `gold`, or empty). A group set (groups.ts) is
 * a column of any other name of type `group` (cells name the unit's
 * groups: `a`, `a;b`). Their cells are stored as sets (sets.ts), not in
 * the units' data.
 *
 * A `list` field holds a list per unit (`ListItem`s: words, or options with
 * a label and optionally a value and colour), e.g. the topics a unit can be
 * coded with, which a question can take as options (`optionsFrom`). In a CSV
 * a cell is a JSON list (`["EU", "NATO"]`, `[{"label": "EU", "color":
 * "blue"}]`) or, in a column uploaded as a list, words with `;` between them.
 *
 * An `image`, `audio` or `video` field is text that is a link to such a
 * file (media.ts: `https:`, or a `data:` URL of that kind), checked at
 * upload; a simple layout shows it as one (`::image`, `::audio`, `::video`).
 * Retyping between text and these keeps the values (if they fit).
 */
export const UnitFieldTypeSchema = z.enum([
  "text",
  "number",
  "boolean",
  "list",
  ...MEDIA_KINDS,
  "set",
  "test_set",
  "group",
]);
export type UnitFieldType = z.infer<typeof UnitFieldTypeSchema>;

/** The types a data column can be given (not the set columns' `set`, `test_set` and `group`). */
export const DATA_FIELD_TYPES = [
  "text",
  "number",
  "boolean",
  "list",
  ...MEDIA_KINDS,
] as const satisfies readonly UnitFieldType[];

export const UnitFieldSchema = z.object({
  name: z.string().superRefine((name, ctx) => {
    const problem = fieldNameProblem(name);
    if (problem) ctx.addIssue({ code: "custom", message: `Field name '${name}': ${problem}` });
  }),
  type: UnitFieldTypeSchema,
  /** What the field holds, for people (and for whoever reuses the design). */
  description: z.string().max(1000).optional(),
});
export type UnitField = z.infer<typeof UnitFieldSchema>;

/**
 * The design's units (docs/architecture.md §8.4): the study's unit fields and
 * their types, the one specification of them. Uploads write it (new
 * columns are added); the design's `$unit` references must be declared.
 */
export const UnitsSpecSchema = z.object({
  fields: z
    .array(UnitFieldSchema)
    .max(500)
    .superRefine((fields, ctx) =>
      fields.forEach((f, i) => {
        if (fields.findIndex((other) => other.name === f.name) < i)
          ctx.addIssue({ code: "custom", path: [i, "name"], message: `Two fields are named '${f.name}'` });
        // A role is in the name: such a column has its role's type, and only it has that type (a group set any other name)
        const wanted = isRoleColumn(f.name) ? setColumnType(f.name) : null;
        if (wanted ? f.type !== wanted : f.type === "set" || f.type === "test_set")
          ctx.addIssue({
            code: "custom",
            path: [i, "type"],
            message: wanted
              ? `'${f.name}' is a column with a role: its type is ${wanted}`
              : `Only the columns with a role (coder_set, part_set, test_set) are of type ${f.type}`,
          });
      }),
    ),
});
export type UnitsSpec = z.infer<typeof UnitsSpecSchema>;

/**
 * What a field may be called: letters, digits and underscores, not starting
 * with a digit, so design versions can refer to it as `$unit.<name>`.
 */
export const UNIT_FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Why a name can't be a field's name (a column with a role or a group set included), or null if it can. */
export function fieldNameProblem(name: string): string | null {
  if (name.length > 64) return "at most 64 characters";
  if (!UNIT_FIELD_NAME.test(name)) return "only letters, digits and _, not starting with a digit";
  if (isReservedName(name)) return `'${name}' can't be used as a name`;
  return null;
}

/** Why a name can't be the name of a field with data (in an upload), or null if it can. */
export function unitFieldNameError(name: string): string | null {
  return fieldNameProblem(name) ?? (isRoleColumn(name) ? "a column with a role: its cells are uploaded as sets" : null);
}

/** Without `_` at the start and end (a loop: a regular expression for it is slow on many `_`). */
function trimUnderscores(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "_") start++;
  while (end > start && text[end - 1] === "_") end--;
  return text.slice(start, end);
}

/**
 * A valid field name for a column header: other characters become `_`
 * (accents dropped), lowercase; `field` if nothing is left, `field_` in
 * front of a leading digit; and `_2`, `_3`, ... if `taken` has it.
 */
export function toUnitFieldName(header: string, taken: ReadonlySet<string> = new Set()): string {
  let name = header
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
  name = trimUnderscores(name).slice(0, 60);
  if (name === "") name = "field";
  if (/^[0-9]/.test(name)) name = `field_${name}`;
  let unique = name;
  for (let n = 2; taken.has(unique); n++) unique = `${name}_${n}`;
  return unique;
}

/**
 * What `$unit` has besides the units' fields: `id`, the unit's id (unless a
 * field is called id), and `test_set`, its test set (`overlap`, `practice`
 * or `gold`; null for a coding unit).
 */
export const UNIT_BUILTINS: readonly string[] = ["id", TEST_SET];

/** The column with the right answer to question `q` on practice and gold units (answerKey.ts). */
export const answerColumn = (question: string) => `answer_${question}`;
/** The column with the feedback on question `q`, shown on practice units when the answer is wrong. */
export const feedbackColumn = (question: string) => `feedback_${question}`;

/**
 * An answer or feedback column (`answer_<q>`, `feedback_<q>`): text, since
 * a cell may hold alternatives (`a|b`) and ranges (`3..5`) (answerKey.ts).
 * It takes numbers and booleans too, whatever its type. Never shown to
 * coders (validation).
 */
export const isAnswerColumn = (name: string) => /^(answer|feedback)_./.test(name);

/**
 * Why an uploaded column can't be an answer or feedback column, or null: the
 * prefixes `answer_` and `feedback_` are reserved for the questions of the
 * study's design (`questions`), so a data column that happens to be called
 * `answer_text` isn't hidden from coders without a word.
 */
export function reservedColumnError(name: string, questions: ReadonlySet<string>): string | null {
  const question = /^(?:answer|feedback)_(.+)$/.exec(name)?.[1];
  if (question === undefined || questions.has(question)) return null;
  return (
    `Column '${name}': names starting with answer_ and feedback_ are reserved for the right answers and feedback ` +
    `of practice and gold units, and '${question}' is not a question of the design. Rename the column, or add the question first`
  );
}

/** The type of a stored value; null for an empty value (fits every type). */
export function typeOfValue(value: UnitDataValue): UnitFieldType | null {
  if (value === null) return null;
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (Array.isArray(value)) return "list";
  return "text";
}

/**
 * The fields of a first upload: every key that occurs, in order of first
 * occurrence, typed by its non-empty values (text if all are empty).
 * An error if a key can't be a field's name, or a field mixes types.
 */
export function fieldsOfUnits(units: UnitData[]): { fields: UnitField[] } | { error: string } {
  const types = new Map<string, UnitFieldType | null>();
  for (const data of units) {
    for (const [name, value] of Object.entries(data)) {
      const problem = types.has(name) ? null : unitFieldNameError(name);
      if (problem) return { error: `Field name '${name}': ${problem}` };
      const type = isAnswerColumn(name) ? "text" : typeOfValue(value);
      const known = types.get(name);
      if (known === undefined || known === null) types.set(name, type);
      else if (type !== null && type !== known) {
        return { error: `Field '${name}' mixes ${known} and ${type} values` };
      }
    }
  }
  return { fields: [...types].map(([name, type]) => ({ name, type: type ?? "text" })) };
}

/**
 * The fields a later upload adds: keys that aren't fields yet, typed by
 * their values (as `fieldsOfUnits`), each with a valid name. Units already
 * stored have no value for them (as if empty).
 */
export function addedFields(units: UnitData[], fields: UnitField[]): { fields: UnitField[] } | { error: string } {
  const known = new Set(fields.map((f) => f.name));
  return fieldsOfUnits(
    units.map((data) => Object.fromEntries(Object.entries(data).filter(([name]) => !known.has(name)))),
  );
}

/** Whether a field type is a set column's (a role column or a group set): stored as sets, not data. */
export const isSetType = (type: UnitFieldType) => type === "set" || type === "test_set" || type === "group";

/** The group sets among the unit fields (groups.ts), by name, in order. */
export const groupSetNames = (fields: readonly UnitField[]): string[] =>
  fields.filter((f) => f.type === "group").map((f) => f.name);

/** The type a set column has: `test_set` for `test_set`, `set` for the other role columns, `group` for a group set. */
export const setColumnType = (name: string): UnitFieldType =>
  name === TEST_SET ? "test_set" : isRoleColumn(name) ? "set" : "group";

/**
 * Why a stored value doesn't fit a field's type, said after the field's
 * name (`is number, got text ("n/a")`), or null if it fits. Empty (null)
 * fits every type; an image, audio or video field's text must be a link
 * to that kind of file (`mediaUrl`).
 */
export function valueMisfit(value: UnitDataValue, type: UnitFieldType): string | null {
  const actual = typeOfValue(value);
  if (actual === null || actual === type) return null;
  if (actual === "text" && isMediaKind(type)) {
    if (mediaUrl(value as string, type) !== null) return null;
    return `is ${type}: ${JSON.stringify(value)} isn't an https:// link`;
  }
  return `is ${type}, got ${actual} (${JSON.stringify(value)})`;
}

/** Why a unit's data doesn't fit the study's fields, or null if it does: the same fields (role columns aside), with fitting values. */
export function checkUnitData(data: UnitData, fields: UnitField[]): string | null {
  const known = new Map(fields.map((f) => [f.name, f.type]));
  for (const [name, value] of Object.entries(data)) {
    const type = known.get(name);
    if (type === undefined) return `Unknown field '${name}' (the fields are: ${fields.map((f) => f.name).join(", ")})`;
    if (isSetType(type)) {
      if (value !== null) return `Field '${name}' is stored as sets: its cells are uploaded as sets`;
      continue;
    }
    const misfit = isAnswerColumn(name) ? null : valueMisfit(value, type);
    if (misfit) return `Field '${name}' ${misfit}`;
  }
  const missing = fields.find((f) => !isSetType(f.type) && !(f.name in data));
  return missing ? `Missing field '${missing.name}'` : null;
}

const NUMBER = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
const BOOLEAN = /^(true|false)$/i;

/**
 * Whether a text is a number as JavaScript writes it: read as a number it
 * is written back the same, so nothing is lost. Not `01234` (a code with a
 * leading zero), an id of more digits than a number holds, `1.50` or `1e3`.
 */
function readsBackAsNumber(text: string): boolean {
  const value = Number(text);
  return NUMBER.test(text) && String(value) === text && (!Number.isInteger(value) || Number.isSafeInteger(value));
}

/**
 * The type of a text column (e.g. from a CSV): number if every non-empty
 * value is a number that reads back as written, boolean if every one is
 * true/false, list if every one is a JSON list, image, audio or video if
 * every one is an https link to such a file (by its extension), else text.
 */
export function inferFieldType(values: string[]): UnitFieldType {
  const filled = values.map((v) => v.trim()).filter((v) => v !== "");
  if (filled.length === 0) return "text";
  if (filled.every(readsBackAsNumber)) return "number";
  if (filled.every((v) => BOOLEAN.test(v))) return "boolean";
  if (filled.every((v) => v.startsWith("[") && parseList(v) !== undefined)) return "list";
  const kind = mediaKindOfUrl(filled[0]);
  if (kind && filled.every((v) => mediaKindOfUrl(v) === kind)) return kind;
  return "text";
}

/** A list cell: a JSON list of words or options, or words with `;` between them; undefined if it doesn't parse. */
export function parseList(raw: string): ListItem[] | undefined {
  const value = raw.trim();
  if (value.startsWith("[")) {
    try {
      const parsed = z.array(ListItemSchema).safeParse(JSON.parse(value));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }
  return value
    .split(";")
    .map((w) => w.trim())
    .filter((w) => w !== "");
}

/**
 * A text value (e.g. a CSV cell) as a value of this type: a number or
 * boolean, or null if empty. Text stays as is; a link (image, audio,
 * video) is trimmed. Undefined if it doesn't parse.
 */
export function parseFieldValue(raw: string, type: UnitFieldType): UnitDataValue | undefined {
  if (type === "text" || isSetType(type)) return raw;
  const value = raw.trim();
  if (value === "") return null;
  if (isMediaKind(type)) return mediaUrl(value, type) ?? undefined;
  if (type === "list") return parseList(value);
  if (type === "number") return NUMBER.test(value) ? Number(value) : undefined;
  return BOOLEAN.test(value) ? value.toLowerCase() === "true" : undefined;
}
