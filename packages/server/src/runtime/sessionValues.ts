import {
  MAX_SESSION_VALUE,
  matchesUrlPattern,
  urlParamKey,
  own,
  type ParticipantParam,
  type SessionItem,
  type StudyKind,
  type UrlParam,
} from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";

// A new session's `$session` values (docs/architecture.md §6-7): the URL
// parameters the design declares, and `source`. Fixed when the session
// starts. Who the coder is follows from how they come in (startSession.ts):
// the coder who signs in with the login's address, or the coder with the
// participant id of the link. The coder's id is a `$session` value too
// (`coder`); their name, participant id, pseudo-ID and email address are
// read from the coder for their own session (`identityValues`), never
// stored with the session. A crowd's URL parameters that are coder details
// are stored on the coder when it is made (`coderDetailValues`).

/**
 * What a new session goes by: the design's Study entry, who the coders are
 * (a team or a crowd, a crowd's participant id, the most coders), whether
 * each coder gets the units of their set (`setPerCoder`: a team's units
 * assigned, with unit blocks), the coders with a set of their own
 * (`coder_set`'s values), and the URL parameters that set an experiment's
 * condition (a link may leave those out).
 */
export interface SessionRules {
  item: SessionItem | null;
  kind: StudyKind;
  participantParam: ParticipantParam | null;
  setPerCoder: boolean;
  ownCoders: readonly string[];
  conditionParams: ReadonlySet<string>;
}

/** Whether a value fits a pattern (in full). */
const fits = (value: string, pattern?: string) => !pattern || matchesUrlPattern(value, pattern);

const invalid = (key: string) =>
  new HttpError(400, `The URL parameter "${key}" has a value this link doesn't accept`, "url_param_invalid");

const missing = (key: string) => new HttpError(400, `This link needs the URL parameter "${key}"`, "url_param_missing");

/** A URL parameter's value, trimmed (none when empty; 400 when too long). */
function read(urlParams: Record<string, string>, key: string): string | undefined {
  const value = own(urlParams, key)?.trim();
  if (value && value.length > MAX_SESSION_VALUE)
    throw new HttpError(400, `The URL parameter "${key}" is too long`, "url_param_invalid");
  return value || undefined;
}

/**
 * A new session's `$session` values from its link: the URL parameters that
 * are design values, and `source`. A missing required URL parameter or one
 * with a value the design doesn't accept is refused (400
 * `url_param_missing` / `url_param_invalid`), so such a link doesn't start;
 * so are those that are coder details (`coderDetailValues`). A parameter
 * that sets an experiment's condition may be left out: the condition is
 * drawn then.
 */
export function sessionValues(rules: SessionRules, urlParams: Record<string, string>): Record<string, string> {
  const session = paramValues(rules, urlParams, (p) => !p.coderDetail);
  paramValues(rules, urlParams, (p) => !!p.coderDetail);
  const source = read(urlParams, "source");
  if (source !== undefined) session.source = source;
  return session;
}

/**
 * A crowd's new coder's details from the link (the URL parameters that are
 * coder details), by name; a team's coders have none (the deploy refuses
 * them).
 */
export function coderDetailValues(rules: SessionRules, urlParams: Record<string, string>): Record<string, string> {
  return rules.kind === "crowd" ? paramValues(rules, urlParams, (p) => !!p.coderDetail) : {};
}

/** The values of the URL parameters `which` picks, by name (refused as `sessionValues` says). */
function paramValues(
  rules: SessionRules,
  urlParams: Record<string, string>,
  which: (p: UrlParam) => boolean,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const p of (rules.item?.urlParams ?? []).filter(which)) {
    const key = urlParamKey(p);
    const value = read(urlParams, key) ?? p.default;
    if (value === undefined) {
      if (rules.conditionParams.has(p.name)) continue;
      throw missing(key);
    }
    const ok = p.values ? p.values.some((v) => v.value === value) : fits(value, p.pattern);
    if (!ok) throw invalid(key);
    values[p.name] = value;
  }
  return values;
}

/**
 * The participant id a crowd's link carries (null: the study's link takes
 * none). A link without it, or with one that doesn't fit, is refused as any
 * URL parameter.
 */
export function linkParticipantId(param: ParticipantParam | null, urlParams: Record<string, string>): string | null {
  if (!param) return null;
  const value = read(urlParams, param.param);
  if (value === undefined) throw missing(param.param);
  if (!fits(value, param.pattern)) throw invalid(param.param);
  return value;
}

/**
 * A preview session's values: like a link's, but never refused. Values come
 * from the preview page's URL parameters (a coder with a set of their own
 * by their id in `coder`, the participant id by its parameter), else the
 * default or first value. Without a set per coder a preview has no coder
 * (nothing is stored).
 */
export function previewSessionValues(rules: SessionRules, urlParams: Record<string, string>): Record<string, string> {
  const session: Record<string, string> = {};
  const given = (key: string) => own(urlParams, key)?.trim().slice(0, MAX_SESSION_VALUE) || undefined;
  for (const p of (rules.item?.urlParams ?? []).filter((p) => !p.coderDetail)) {
    // A parameter that sets a condition is left out unless given: the condition is drawn
    const first = rules.conditionParams.has(p.name) ? undefined : p.values?.[0]?.value;
    const value = given(urlParamKey(p)) ?? p.default ?? first;
    if (value !== undefined) session[p.name] = value;
  }
  if (rules.setPerCoder) {
    const coder = given("coder") ?? rules.ownCoders[0];
    if (coder !== undefined) session.coder = coder;
  }
  const participant = rules.participantParam;
  const participantId = participant ? given(participant.param) : undefined;
  if (participantId) session.participant_id = participantId;
  return session;
}

/** Who the coder is, as their own session's `$session` values: what they have of name, participant id, pseudo-ID and email address. */
export function identityValues(
  who: { name: string | null; participantId: string | null; pseudoId: string } | undefined,
  email: string | null,
): Record<string, string> {
  const values = { coder_name: who?.name, participant_id: who?.participantId, pseudo_id: who?.pseudoId, email };
  return Object.fromEntries(Object.entries(values).filter((e): e is [string, string] => !!e[1]));
}
