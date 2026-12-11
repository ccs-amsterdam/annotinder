import { CoderStudySchema, type CoderStudy } from "@annotinder/contracts";
import { z } from "zod";
import { CLIENT_HEADERS } from "../api/httpCoderApi";
import { codeLinkUrl, withLoginChoice } from "./coderSession";
import { readStoredJson, writeStored } from "../utils/browserStorage";

// The studies this browser took part in, for the coder home (`/code`):
// the server keeps a device's sessions apart per study (docs/coder-identity.md
// §4: it can't list them), so the browser remembers which studies it opened,
// and asks each for its session's summary. Only the deployment and the URL
// parameters (e.g. a coder id: it is part of the session's key), never
// a link's secret: the device's cookie continues the session. With a
// signed-in coder's login, the server adds their studies (a study not opened yet with its link).

const STORAGE_KEY = "annotinder:studies";
const MAX_STUDIES = 50;

export interface OpenedStudy {
  deployment: string;
  params: Record<string, string>;
}

const OpenedStudiesSchema = z.array(z.object({ deployment: z.string(), params: z.record(z.string(), z.string()) }));

/** The studies kept in this browser (none if storage is off or holds something else). */
function read(): OpenedStudy[] {
  const parsed = OpenedStudiesSchema.safeParse(readStoredJson(STORAGE_KEY) ?? []);
  return parsed.success ? parsed.data : [];
}

/** Keeps the most recent studies (storage full or off: the home page just lists fewer). */
function write(studies: OpenedStudy[]): void {
  writeStored(STORAGE_KEY, JSON.stringify(studies.slice(0, MAX_STUDIES)));
}

const same = (a: OpenedStudy, b: OpenedStudy) =>
  a.deployment === b.deployment && JSON.stringify(a.params) === JSON.stringify(b.params);

/** Remembers a study this browser opened (most recent first). */
export function rememberStudy(study: OpenedStudy): void {
  write([study, ...read().filter((s) => !same(s, study))]);
}

export type StudyEntry = OpenedStudy & { study: CoderStudy; elsewhere: boolean };

/**
 * Where a study continues: its page, with its URL parameters (no link: the
 * device's cookie resumes the session). A session of the login on another
 * device has no cookie here: the page is told to code with the account. A
 * study the coder hasn't opened yet starts from its link.
 */
export function continueUrl(
  entry: Pick<StudyEntry, "deployment" | "params" | "elsewhere"> & { study?: Pick<CoderStudy, "link"> },
): string {
  if (entry.study?.link) return codeLinkUrl(entry.deployment, entry.study.link);
  const query = new URLSearchParams(entry.params).toString();
  const page = `/code/${encodeURIComponent(entry.deployment)}${query ? `?${query}` : ""}`;
  return entry.elsewhere ? withLoginChoice(page) : page;
}

/**
 * The studies to show: this browser's (asked one by one; forgotten when the
 * server has no session for them), and with a login, the coder's sessions
 * on other devices.
 */
export async function loadStudies(apiUrl: string): Promise<StudyEntry[]> {
  const opened = read();
  const here = await Promise.all(
    opened.map(async (o) => {
      const res = await fetch(`${apiUrl}/d/${encodeURIComponent(o.deployment)}/summary`, {
        headers: { ...CLIENT_HEADERS, "x-url-params": new URLSearchParams(o.params).toString() },
        credentials: "same-origin",
      }).catch(() => null);
      if (res?.status === 404) return { opened: o, study: null, gone: true };
      const parsed = res?.ok ? CoderStudySchema.safeParse(await res.json()) : null;
      return { opened: o, study: parsed?.success ? parsed.data : null, gone: false };
    }),
  );
  write(here.filter((h) => !h.gone).map((h) => h.opened));
  const entries: StudyEntry[] = here.flatMap((h) =>
    h.study ? [{ ...h.opened, study: h.study, elsewhere: false }] : [],
  );
  // A logged-in coder's sessions on other devices (none without a login)
  const res = await fetch(`${apiUrl}/coder/sessions`, { headers: CLIENT_HEADERS, credentials: "same-origin" }).catch(
    () => null,
  );
  const mine = res?.ok ? z.array(CoderStudySchema).safeParse(await res.json()) : null;
  for (const study of mine?.success ? mine.data : []) {
    if (!entries.some((e) => e.deployment === study.deployment))
      entries.push({ deployment: study.deployment, params: {}, study, elsewhere: true });
  }
  return entries;
}
