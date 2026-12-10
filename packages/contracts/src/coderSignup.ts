import { z } from "zod";

// Expert coders who sign themselves up, and coder sets handed out as coders
// come (docs/architecture.md §6.1, the Coders page). Study settings, live:
// they reach coders without a deploy.

/** An email domain: `uni.nl`, `mail.uni.nl`. */
const EmailDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "An email domain looks like uni.nl");

/** The longest time a set may wait for its coder: a year, in hours. */
export const MAX_IDLE_HOURS = 365 * 24;

/** The hours a set waits for its coder when the researcher switches giving sets back on. */
export const DEFAULT_IDLE_HOURS = 48;

export const CoderSignupSchema = z.object({
  /** Anyone who signs in on the study's link becomes an expert coder (named after their login: `nameOfLogin`). */
  open: z.boolean(),
  /** With `open`: only addresses of this domain (and its subdomains). null: any address. */
  emailDomain: EmailDomainSchema.nullable(),
  /** With `open`: the most expert coders the study has; then "This study is full". null: no maximum. */
  maxCoders: z.number().int().positive().max(100_000).nullable(),
  /** Coders who code their own units can take another set when they finish (**Code another set**). */
  moreSets: z.boolean(),
  /**
   * With `open` or `moreSets`: a set its coder hasn't started goes back to
   * the sets without a coder after this many hours without activity.
   * null: sets stay with their coder.
   */
  idleHours: z.number().int().min(1).max(MAX_IDLE_HOURS).nullable(),
});
export type CoderSignup = z.infer<typeof CoderSignupSchema>;

/** A study's sign-up settings until changed: nobody signs up, no more sets, sets stay with their coder. */
export const DEFAULT_CODER_SIGNUP: CoderSignup = {
  open: false,
  emailDomain: null,
  maxCoders: null,
  moreSets: false,
  idleHours: null,
};

/** Whether sets are handed out as coders come: a coder without a set gets the next set nobody has. */
export const handsOutSets = (signup: CoderSignup): boolean => signup.open || signup.moreSets;

/** Whether an address may sign up under these settings (its domain, or a subdomain of it). */
export function signupAllows(signup: CoderSignup, email: string): boolean {
  if (!signup.open) return false;
  if (signup.emailDomain === null) return true;
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return domain === signup.emailDomain || domain.endsWith(`.${signup.emailDomain}`);
}

/** Response for the coder's `POST /sets/next`: the set they got, and its units. */
export const TakeSetResponseSchema = z.object({ set: z.string(), units: z.number().int().nonnegative() });
export type TakeSetResponse = z.infer<typeof TakeSetResponseSchema>;
