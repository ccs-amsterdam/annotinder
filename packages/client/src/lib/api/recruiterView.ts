import {
  RECRUITER_PATH,
  RECRUITER_SECRET_HEADER,
  RecruiterViewSchema,
  type RecruiterView,
} from "@annotinder/contracts";

/**
 * The recruiter page's address (`/recruit/<publicId>#<secret>`): the secret
 * is in the fragment, which browsers don't send to a server (no log or
 * proxy sees it); the page sends it in a header.
 */
export function recruiterPageUrl(publicId: string, secret: string): string {
  return `${window.location.origin}${RECRUITER_PATH}/${publicId}#${encodeURIComponent(secret)}`;
}

/** The secret in the page's fragment, as `recruiterPageUrl` wrote it ("" when unreadable). */
export function recruiterSecretOf(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return "";
  }
}

/** The recruiter page's data; null when there is none (a wrong secret, or the page was turned off or renewed). */
export async function loadRecruiterView(
  apiUrl: string,
  publicId: string,
  secret: string,
): Promise<RecruiterView | null> {
  const res = await fetch(`${apiUrl}${RECRUITER_PATH}/${encodeURIComponent(publicId)}`, {
    headers: { [RECRUITER_SECRET_HEADER]: secret },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Request to ${RECRUITER_PATH} failed (${res.status})`);
  return RecruiterViewSchema.parse(await res.json());
}
