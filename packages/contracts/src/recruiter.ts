import { z } from "zod";
import { own } from "./common.js";
import { sessionItem, urlParamKey, type SessionItem } from "./design/session.js";
import { joinParticipantParam, type Join } from "./join.js";
import { forEachItem } from "./design/walk.js";

// The recruiter page (docs/client.md §7 "Links"): a read-only page for
// whoever recruits the participants of a study coders join by a link (a panel company, a
// research assistant), reached by a secret address without signing in. What
// a recruiter needs, never answers or who the coders are.

/** The client's page: `/recruit/<publicId>#<secret>` (the secret in the fragment never reaches a server log). */
export const RECRUITER_PATH = "/recruit";

/** The public endpoint (`GET /recruit/:publicId`) reads the page's secret from this header. */
export const RECRUITER_SECRET_HEADER = "x-recruiter-secret";

/** How many days the recruiter page counts per day, today included. */
export const RECRUITER_DAYS = 14;

/** The researchers' view of a study's recruiter page (`/study/:studyId/recruiter`): its secret, for the address. */
export const RecruiterPageSchema = z.object({
  secret: z.string(),
  created: z.coerce.date(),
});
export type RecruiterPage = z.infer<typeof RecruiterPageSchema>;

/**
 * A URL parameter a link takes (the design's `urlParams`, and the link's
 * participant id). `required`: a link without it doesn't start; else it has
 * a default or may be left out. `values`: the values it takes, if listed;
 * `pattern`: a regular expression the value matches in full.
 */
export const LinkParamSchema = z.object({
  /** The key in the URL, e.g. `PROLIFIC_PID`. */
  key: z.string(),
  /** What it is: `participant id`, or the parameter's name in the design. */
  name: z.string(),
  participantId: z.boolean(),
  required: z.boolean(),
  values: z.array(z.string()).optional(),
  pattern: z.string().optional(),
  default: z.string().optional(),
  description: z.string().optional(),
});
export type LinkParam = z.infer<typeof LinkParamSchema>;

/** The link's participant id as a URL parameter (none with sign-in, or a link without one). */
function participantParam(join: Join | null): LinkParam[] {
  const participant = joinParticipantParam(join);
  if (!participant) return [];
  const { param, pattern, optional } = participant;
  return [
    { key: param, name: "participant id", participantId: true, required: !optional, ...(pattern ? { pattern } : {}) },
  ];
}

/** The URL parameters a study's link takes (its Study entry, how coders join): the participant id first. */
export function linkParams(session: SessionItem | null, join: Join | null): LinkParam[] {
  const declared = (session?.urlParams ?? []).map((p): LinkParam => ({
    key: urlParamKey(p),
    name: p.name,
    participantId: false,
    required: p.default === undefined,
    ...(p.values ? { values: p.values.map((v) => v.value) } : {}),
    ...(p.pattern ? { pattern: p.pattern } : {}),
    ...(p.default !== undefined ? { default: p.default } : {}),
    ...(p.description ? { description: p.description } : {}),
  }));
  return [...participantParam(join), ...declared];
}

/** A link's required URL parameters with placeholders, as `KEY=<name>` (filled in by whoever shares the link). */
export const linkParamPlaceholders = (params: readonly LinkParam[]): string[] =>
  params.filter((p) => p.required).map((p) => `${p.key}=<${p.name}>`);

/** How a session ends at an end item, or at the study's normal end (`complete`). */
export const EndOutcomeSchema = z.enum(["complete", "screenout"]);

/** Where participants are sent when they end this way: a URL (may hold `$var` and `$session` references), or null: nowhere. */
export const EndingSchema = z.object({
  outcome: EndOutcomeSchema,
  redirectUrl: z.string().nullable(),
});
export type Ending = z.infer<typeof EndingSchema>;

type EndLike = { type?: unknown; outcome?: unknown; redirectUrl?: unknown; redirectSetting?: unknown };

/**
 * The ways a design ends, each with where it sends participants: the
 * normal end (complete), and the design's end items. `urls`: the study's
 * redirect settings (`redirectSetting`; one not set sends nowhere). Each
 * outcome and URL once, `complete` first.
 */
export function designEndings(items: readonly unknown[], urls: Record<string, string>): Ending[] {
  const endings: Ending[] = [];
  const add = (outcome: Ending["outcome"], end: EndLike) => {
    const url = typeof end.redirectSetting === "string" ? own(urls, end.redirectSetting) : end.redirectUrl;
    const redirectUrl = typeof url === "string" && url !== "" ? url : null;
    if (!endings.some((e) => e.outcome === outcome && e.redirectUrl === redirectUrl))
      endings.push({ outcome, redirectUrl });
  };
  add("complete", sessionItem(items)?.end ?? {});
  forEachItem<EndLike>(items, (item) => {
    const outcome = EndOutcomeSchema.safeParse(item.outcome);
    if (item.type === "end" && outcome.success) add(outcome.data, item);
  });
  return endings.sort((a, b) => (a.outcome === b.outcome ? 0 : a.outcome === "complete" ? -1 : 1));
}

/** Sessions by how far they got: started, and ended per outcome (`quit`: the participant stopped). */
export const RecruiterCountsSchema = z.object({
  started: z.number().int().nonnegative(),
  complete: z.number().int().nonnegative(),
  screenout: z.number().int().nonnegative(),
  quit: z.number().int().nonnegative(),
});
export type RecruiterCounts = z.infer<typeof RecruiterCountsSchema>;

/**
 * `GET /recruit/:publicId` (no sign-in; the page's secret in
 * `x-recruiter-secret`): the recruiter page. Counts only: no answers, no
 * coder ids, participant ids or email addresses.
 */
export const RecruiterViewSchema = z.object({
  /** The study's public title (the design's `public.title`), if it has one. */
  title: z.string().nullable(),
  /** Coding is on: deployed and not paused. */
  live: z.boolean(),
  /** The study's link(s), not retired: the secret, for `/code/<publicId>?link=<secret>`; `open`: takes new participants. */
  links: z.array(z.object({ secret: z.string(), open: z.boolean() })),
  /** The URL parameters a link takes. */
  params: z.array(LinkParamSchema),
  endings: z.array(EndingSchema),
  /** Every session of the study's participants (not the researchers' own). */
  total: RecruiterCountsSchema,
  /** Per day (UTC, `YYYY-MM-DD`) the last `RECRUITER_DAYS` days, oldest first: sessions started and ended that day. */
  days: z.array(RecruiterCountsSchema.extend({ day: z.string() })),
});
export type RecruiterView = z.infer<typeof RecruiterViewSchema>;
