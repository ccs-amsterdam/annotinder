import {
  DEFAULT_CODER_SIGNUP,
  JoinSchema,
  joinSignup,
  type CoderSignup,
  type Join,
  type LinkJoin,
} from "@annotinder/contracts";

/** What joining by a link can be refined with: the participant id, and the most coders. */
export type LinkSettings = Omit<LinkJoin, "signIn">;

/**
 * How coders join as the form holds it: the answer (null: none yet), and
 * the refinements of both answers, so switching between them loses nothing.
 */
export interface JoinDraft {
  signIn: boolean | null;
  signup: CoderSignup;
  link: LinkSettings;
}

export function joinDraft(join: Join | null): JoinDraft {
  if (join === null) return { signIn: null, signup: DEFAULT_CODER_SIGNUP, link: {} };
  if (join.signIn) return { signIn: true, signup: joinSignup(join), link: {} };
  const { signIn, ...link } = join;
  return { signIn, signup: DEFAULT_CODER_SIGNUP, link };
}

/** The setting the form would save: null without an answer, or the first thing wrong with it. */
export function draftJoin(draft: JoinDraft): { join: Join | null; problem: string | null } {
  if (draft.signIn === null) return { join: null, problem: null };
  const written = draft.signIn
    ? { signIn: true, ...(draft.signup.open ? { signup: draft.signup } : {}) }
    : { signIn: false, ...draft.link };
  const parsed = JoinSchema.safeParse(written);
  return parsed.success
    ? { join: parsed.data, problem: null }
    : { join: null, problem: parsed.error.issues[0]?.message ?? "Not a valid setting" };
}
