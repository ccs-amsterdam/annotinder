import { z } from "zod";
import { SafeNameSchema } from "../common.js";
import { urlPatternError } from "./urlPattern.js";
import type { AnyVariableType } from "./variableTypes.js";

// What a session starts with (docs/architecture.md §6-7): who the coders
// are is the study's (contracts studyKind.ts), and a crowd's design has, in
// its Study entry, the URL parameters a link may carry (context such as a
// distribution channel, or a panel's ids for its return link). They are
// design variables (`$var.<name>`, like questions and Random groups),
// stored on the session when it starts; a parameter can be a coder detail
// instead (`coderDetail`): stored on the coder, not usable in the design.
// `$session.<name>` holds only the built-in values (`RESERVED_SESSION_NAMES`).

/**
 * The `$session` values, built in: who the coder is (`coder`, their
 * random id; `coder_name`, a signed-in coder's name; `participant_id`, the
 * id from the link; `email`, the address the session signed in
 * with; `pseudo_id`, the coder's pseudo-ID), and the `source` URL parameter.
 * No URL parameter can have these names.
 */
export const RESERVED_SESSION_NAMES = [
  "coder",
  "coder_name",
  "participant_id",
  "email",
  "pseudo_id",
  "source",
] as const;

/** The coder link's own query names (`/code/<study>?link=…`, a continue link, the return from logging in): no URL parameter can use them. */
export const RESERVED_URL_KEYS: readonly string[] = ["link", "continue", "login"];

/** The longest value a session parameter takes (participant ids are short; it also bounds a pattern match). */
export const MAX_SESSION_VALUE = 256;

/** A URL parameter name, as it appears in links (e.g. `PROLIFIC_PID`). */
export const UrlParamNameSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_.~-]+$/, "A URL parameter name is letters, digits, _, -, . or ~");

/** A regular expression a URL parameter's value must match in full, e.g. `[0-9a-f]{24}` or `a|b|c` (urlPattern.ts). */
export const UrlParamPatternSchema = z
  .string()
  .min(1)
  .max(256)
  .superRefine((p, ctx) => {
    const problem = urlPatternError(p);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

/**
 * A URL parameter that is a coder detail, not a design variable: stored on
 * the coder when they first come, never `$var`.
 * `personalData`: shown only to who may see coders' personal data (the
 * `coders:details` scope); otherwise to whoever sees the coders.
 */
export const UrlDetailSchema = z.strictObject({ personalData: z.boolean() });
export type UrlDetail = z.infer<typeof UrlDetailSchema>;

/**
 * A crowd's URL parameter (docs/architecture.md §7): added to the link as
 * `?<param>=<value>` by whoever shares it (default key: the name), e.g. a
 * distribution channel or a panel's id for its return link. Required unless
 * it has a `default` or sets an experiment's condition (`conditionParams`:
 * a coder without a value is drawn). Its value may be any (up to 256 characters), match a
 * `pattern`, or be one of `values`. A design variable (`$var.<name>`,
 * `urlParamVariable`), or a coder detail (`coderDetail`).
 */
export const UrlParamSchema = z
  .strictObject({
    name: SafeNameSchema,
    param: UrlParamNameSchema.optional(),
    values: z
      .array(z.strictObject({ value: z.string().min(1).max(MAX_SESSION_VALUE), label: z.string().optional() }))
      .min(1, "List at least one value")
      .max(1000)
      .optional(),
    pattern: UrlParamPatternSchema.optional(),
    default: z.string().max(MAX_SESSION_VALUE).optional(),
    /** What it is, for the researcher. */
    description: z.string().max(500).optional(),
    /** A coder detail instead of a design variable. */
    coderDetail: UrlDetailSchema.optional(),
  })
  .refine((p) => !(RESERVED_SESSION_NAMES as readonly string[]).includes(p.name), {
    message: `${RESERVED_SESSION_NAMES.join(", ")} are built in: choose another name`,
    path: ["name"],
  })
  .refine((p) => !(p.values && p.pattern), { message: "Give values or a pattern, not both", path: ["pattern"] });
export type UrlParam = z.infer<typeof UrlParamSchema>;

/**
 * A crowd's individual links: the participant id from a URL parameter of
 * the link (`participant_id` by default, or e.g. `PROLIFIC_PID`), optionally
 * matching a pattern: `$session.participant_id`, how a returning coder is
 * found. A link without it doesn't start. A participant id is pseudonymous
 * (as a panel's ids are): a new coder's pseudo-ID is their participant id.
 * `personalData`: the ids tell who someone is (an email address, a student
 * number): a new coder gets a random pseudo-ID, and the participant id is
 * shown only to who may see coders' personal data, like a coder detail
 * marked so (`UrlDetailSchema`).
 */
export const DEFAULT_PARTICIPANT_PARAM = "participant_id";

export const ParticipantParamSchema = z.strictObject({
  param: UrlParamNameSchema,
  pattern: UrlParamPatternSchema.optional(),
  personalData: z.boolean().optional(),
});
export type ParticipantParam = z.infer<typeof ParticipantParamSchema>;

/**
 * What coders see about a study (the design's `public`, docs/glossary.md
 * §2): its title, on the coder home and the coding screen. The study's
 * own name stays private (it may tell what the study is about). Room for a
 * description or a thumbnail later.
 */
export const PublicInfoSchema = z.strictObject({
  /** The study's title, as coders see it. */
  title: z.string().trim().min(1).max(200),
});
export type PublicInfo = z.infer<typeof PublicInfoSchema>;

/**
 * The study's normal end (the Study entry's `end`): what coders see when
 * they get through the whole design, and where they are sent, e.g. a
 * panel's return link. End items in the design are for ending early. Coders
 * get it as an end item named `_end` after the last item (`toCoderItems`).
 */
export const StudyEndSchema = z.strictObject({
  message: z.string().optional().describe("Shown at the end: a markdown template like a question text."),
  redirectUrl: z
    .string()
    .optional()
    .describe("Where to send the coder, e.g. a panel's return link. May contain $var references (URL-encoded)."),
  redirectSetting: SafeNameSchema.optional().describe(
    "Instead of redirectUrl: the name of a deployment setting holding the URL (the study's settings).",
  ),
});
export type StudyEnd = z.infer<typeof StudyEndSchema>;

/** The end item coders get for the study's normal end (`StudyEndSchema`). Reserved: no item may have this name. */
export const STUDY_END_NAME = "_end";

/**
 * How the coding screen looks (docs/client.md §4 "Display"). `theme`:
 * `coder` (default) lets coders choose light or dark; `light` / `dark` for
 * everyone (e.g. images made for one background).
 */
export const DisplaySchema = z.strictObject({
  theme: z.enum(["coder", "light", "dark"]).optional(),
  /**
   * Where coders may choose answers with keys (their answer shortcuts, which
   * they turn on themselves): `false` turns them off for the questions about
   * the coder (outside unit loops) or the questions about units. Absent:
   * allowed. Moving, Space / Enter and the Ctrl commands always work.
   */
  answerKeys: z
    .strictObject({ coderQuestions: z.boolean().optional(), unitQuestions: z.boolean().optional() })
    .optional(),
});
export type Display = z.infer<typeof DisplaySchema>;

/**
 * The Study entry: the design's `session` (the URL parameters, the normal
 * end and the display) and its `public` info, as
 * the first item of the design's items (`designItems`). Validation, the
 * runtime and the editor work on it there; it is stored as the design's
 * `session` and `public` (`splitDesignItems`).
 */
export const SessionItemSchema = z.strictObject({
  type: z.literal("session"),
  label: z.string().optional(),
  /** The URL parameters a link may carry (a crowd's only). */
  urlParams: z.array(UrlParamSchema).max(20).optional(),
  /** The study's normal end: its message and redirect. */
  end: StudyEndSchema.optional(),
  /** How the coding screen looks: the theme, where answer keys work. */
  display: DisplaySchema.optional(),
  /** The design's `public` (stored apart from the session). */
  public: PublicInfoSchema.optional(),
});
export type SessionItem = z.infer<typeof SessionItemSchema>;

/**
 * The design's `session` (docs/architecture.md §6): how a coder's session
 * starts. Always there (`{}`: the defaults).
 */
export const SessionSpecSchema = SessionItemSchema.omit({ type: true, public: true });
export type SessionSpec = z.infer<typeof SessionSpecSchema>;

/** A session with the defaults: no URL parameters. */
export const EMPTY_SESSION: SessionSpec = {};

/**
 * A design's items with the Study entry (its session and public info) as
 * the first item: what validation, the runtime and the editor work on.
 */
export function designItems<T>(design: {
  items: readonly T[];
  session?: SessionSpec | null;
  public?: PublicInfo | null;
}): (T | SessionItem)[] {
  const study: SessionItem = {
    type: "session",
    ...(design.session ?? EMPTY_SESSION),
    ...(design.public ? { public: design.public } : {}),
  };
  return [study, ...design.items];
}

/** The other way round: the Study entry out of the items, into the design's `session` and `public`. */
export function splitDesignItems<T>(items: readonly T[]): {
  items: T[];
  session: SessionSpec;
  public: PublicInfo | null;
} {
  const found = items.find((i) => (i as { type?: unknown } | null)?.type === "session") as SessionItem | undefined;
  const rest = items.filter((i) => i !== (found as unknown));
  if (!found) return { items: rest, session: EMPTY_SESSION, public: null };
  const { type: _type, public: info, ...session } = found;
  void _type;
  return { items: rest, session: session as SessionSpec, public: info ?? null };
}

/** The URL key of a URL parameter. */
export const urlParamKey = (p: UrlParam) => p.param ?? p.name;

/** The Study entry among a design's items (`designItems`), if there. */
export function sessionItem(items: readonly unknown[]): SessionItem | null {
  const found = items.find((i) => (i as { type?: unknown } | null)?.type === "session");
  return (found as SessionItem | undefined) ?? null;
}

/** The URL parameters of a design that are design variables (`$var.<name>`): not coder details. */
export function variableParams(items: readonly unknown[]): UrlParam[] {
  return (sessionItem(items)?.urlParams ?? []).filter((p) => typeof p?.name === "string" && !p.coderDetail);
}

/**
 * A URL parameter as a design variable (`$var.<name>`): one value, with
 * its listed values (and their labels) as options; any value is open text.
 */
export function urlParamVariable(param: Pick<UrlParam, "values">): AnyVariableType {
  return param.values ? { type: "nominal", question: "", options: param.values } : { type: "text", question: "" };
}

/** The URL parameters of a design that are coder details (`coderDetail`), not design values. */
export function coderDetailParams(items: readonly unknown[]): UrlParam[] {
  return (sessionItem(items)?.urlParams ?? []).filter((p) => !!p?.coderDetail);
}

/** A simple email address check: one `@`, a dot inside the domain, no spaces, `;` or `#`. */
export function isEmail(value: string): boolean {
  if (/[\s;#]/.test(value)) return false;
  const [local, domain, ...rest] = value.split("@");
  return rest.length === 0 && local!.length > 0 && domain !== undefined && domain.slice(1, -1).includes(".");
}
