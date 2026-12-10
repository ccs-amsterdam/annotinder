import { signupAllows, type CoderSignup } from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coders } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { insertCoders, lockCoders } from "./studyCoders.js";

// Expert coders who register themselves (the study's `coder_signup`,
// contracts coderSignup.ts; docs/coder-identity.md §5).

/**
 * Makes the address that signed in an expert coder of the study, if its
 * sign-up lets it (`signupAllows`; else 403 `email_not_allowed`) and the
 * study has fewer expert coders than its maximum (else 403 `study_full`).
 * Without a name: it comes from the login (`confirmCoderEmail`). Returns
 * their id.
 */
export async function signUpExpert(db: Db, studyId: number, email: string, signup: CoderSignup): Promise<string> {
  if (!signupAllows(signup, email))
    throw new HttpError(403, "This email address has no access to this study", "email_not_allowed");
  await lockCoders(db, studyId);
  const experts = await db.$count(coders, and(eq(coders.studyId, studyId), eq(coders.kind, "expert")));
  if (signup.maxCoders !== null && experts >= signup.maxCoders)
    throw new HttpError(403, "This study is full", "study_full");
  const [made] = await insertCoders(db, studyId, [{ kind: "expert", email: email.toLowerCase() }]);
  return made!.coder;
}
