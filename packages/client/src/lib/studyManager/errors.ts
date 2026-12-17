import { StudyContactSchema, type StudyContact } from "@annotinder/contracts";

/** A failure that may go away by itself (no connection, or a server or proxy problem): saving tries again. */
export function isTransient(err: unknown): boolean {
  if (err instanceof TypeError) return true; // fetch: network error
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" && (status >= 500 || status === 408 || status === 429);
}

/** The server refused what was sent (400): sending the same again is refused again. */
export function isRefusal(err: unknown): boolean {
  return (err as { status?: unknown } | null)?.status === 400;
}

/** The server's machine-readable error code (e.g. `design_changed`), if any. */
export function errorCodeOf(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

/** An error as the snapshot shows it. */
export interface ErrorFields {
  error: string;
  errorCode: string | null;
  errorStudyId: number | null;
  errorEmail: string | null;
  errorContact: StudyContact | null;
}

/**
 * An error's message and code, the study it names (`researcher_link`), the
 * address (`anonymous_start`) and the study's contact person (`coder_has_session`).
 */
export function errorFields(err: unknown): ErrorFields {
  const { studyId, email, contact } = (err ?? {}) as {
    studyId?: unknown;
    email?: unknown;
    contact?: unknown;
  };
  const parsed = StudyContactSchema.safeParse(contact);
  return {
    error: err instanceof Error ? err.message : String(err),
    errorCode: errorCodeOf(err),
    errorStudyId: typeof studyId === "number" ? studyId : null,
    errorEmail: typeof email === "string" ? email : null,
    errorContact: parsed.success ? parsed.data : null,
  };
}
