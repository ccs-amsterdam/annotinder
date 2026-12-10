import { z } from "zod";

// Expert coders who register themselves (docs/coder-identity.md §5, the
// Coders page): anyone who signs in on the study's link becomes an expert
// coder. For studies where every coder gets all units or units from a
// shared queue; a study where each coder has their own set makes the coders
// with their sets. A study setting, live: it reaches coders without a deploy.

/** An email domain: `uni.nl`, `mail.uni.nl`. */
const EmailDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "An email domain looks like uni.nl");

export const CoderSignupSchema = z.object({
  /** Anyone who signs in on the study's link becomes an expert coder (named after their login). */
  open: z.boolean(),
  /** With `open`: only addresses at this domain (and its subdomains). null: any address. */
  emailDomain: EmailDomainSchema.nullable(),
  /** With `open`: the most expert coders the study has; then "This study is full". null: no maximum. */
  maxCoders: z.number().int().positive().max(100_000).nullable(),
});
export type CoderSignup = z.infer<typeof CoderSignupSchema>;

/** A study's sign-up until changed: nobody registers themselves. */
export const DEFAULT_CODER_SIGNUP: CoderSignup = { open: false, emailDomain: null, maxCoders: null };

/** Whether an address may register under these settings (its domain, or a subdomain of it). */
export function signupAllows(signup: CoderSignup, email: string): boolean {
  if (!signup.open) return false;
  if (signup.emailDomain === null) return true;
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return domain === signup.emailDomain || domain.endsWith(`.${signup.emailDomain}`);
}
