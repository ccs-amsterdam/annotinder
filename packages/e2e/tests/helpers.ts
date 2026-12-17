import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { AnnotationRow, CoderProgress, StudyKind, StudyResponse } from "@annotinder/contracts";

/** The researcher API, as the development user (the test server takes development auth headers). */
export const DEV_HEADERS = {
  "x-dev-role": "ADMIN",
  "x-dev-email": "dev@example.com",
  "content-type": "application/json",
};

/** A design's top-level end items go in a branch. */
const endsInBranches = (items: unknown[]) =>
  items.map((i) =>
    (i as { type?: string }).type === "end" ? { type: "branch", condition: { script: "true" }, children: [i] } : i,
  );

/** A design's items as blocks: each run of coder items (not the Study entry, not a unit loop) in a coder block. */
function inBlocks(items: unknown[]): unknown[] {
  const out: unknown[] = [];
  let block: { type: "coder_block"; children: unknown[] } | null = null;
  for (const item of items) {
    const type = (item as { type?: string }).type;
    if (type === "session" || type === "unit_loop" || type === "coder_block") {
      out.push(item);
      block = null;
    } else {
      if (!block) out.push((block = { type: "coder_block", children: [] }));
      block.children.push(item);
    }
  }
  return out;
}

export async function api<T>(request: APIRequestContext, method: string, path: string, data?: unknown): Promise<T> {
  const items = (data as { items?: unknown })?.items;
  const newDesign = method === "POST" && /^\/study\/(\d+)\/design$/.exec(path);
  let body = data;
  if (newDesign && Array.isArray(items)) {
    body = { ...(data as object), items: inBlocks(endsInBranches(items)) };
  } else if (method === "POST" && (path === "/study" || path === "/study/from-recipe")) {
    // A test's study is a crowd unless it says otherwise
    body = { kind: "crowd", ...(data as object) };
  }
  const res = await request.fetch(`/api${path}`, {
    method,
    headers: DEV_HEADERS,
    data: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(res.ok(), `${method} ${path}: ${res.status()} ${await res.text()}`).toBe(true);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Saves a design for the study (`POST /design`) and deploys it; the new design version. */
export async function deployDesign(
  request: APIRequestContext,
  studyId: number,
  design: object,
): Promise<{ id: number }> {
  const version = await api<{ id: number }>(request, "POST", `/study/${studyId}/design`, design);
  await api(request, "PUT", `/study/${studyId}/deployment`, { designVersionId: version.id });
  return version;
}

/**
 * A list of the researcher API (`{ <items>: [...], next? }`): its items
 * (the tests' lists fit one page).
 */
export async function list<T>(request: APIRequestContext, path: string): Promise<T[]> {
  const page = await api<Record<string, unknown>>(request, "GET", path);
  const items = Object.values(page).find((value) => Array.isArray(value));
  expect(items, `GET ${path} is a list`).toBeDefined();
  return items as T[];
}

/** A new study from an example, and the link of its (first) link. */
export async function fromExample(
  request: APIRequestContext,
  example: string,
): Promise<{ study: StudyResponse; link: string }> {
  const study = await api<StudyResponse>(request, "POST", "/study/from-example", { example });
  return { study, link: await studyLink(request, study) };
}

/**
 * The swipe example (coders sign in) with a new coder, dana, who has carla's
 * units: the example's coders already coded theirs. Signs `page` in as dana.
 */
export async function swipeExample(
  request: APIRequestContext,
  page: Page,
): Promise<{ study: StudyResponse; link: string }> {
  const example = await fromExample(request, "swipe-sentiment");
  const { id } = example.study;
  const ids = await addCoders(request, id, ["dana"]);
  const carla = (await coderIds(request, id)).carla;
  const groups = await api<{ name: string; sets: { name: string; unitIds: number[] }[] }[]>(
    request,
    "GET",
    `/study/${id}/sets`,
  );
  const sets = groups
    .find((g) => g.name === "coder_set")!
    .sets.map((set) => (set.name === carla ? { ...set, name: ids.dana! } : set));
  await api(request, "PUT", `/study/${id}/sets/coder_set`, { sets });
  const { designVersionId } = await api<{ designVersionId: number }>(request, "GET", `/study/${id}/deployment`);
  await api(request, "PUT", `/study/${id}/deployment`, { designVersionId, units: true });
  await signIn(page, "dana");
  await joinStudy(page, example.study.publicId);
  return example;
}

/** A study with a public link with the swipe example's question, on `count` headlines. */
export async function publicSwipe(
  request: APIRequestContext,
  count = 5,
): Promise<{ study: StudyResponse; link: string }> {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Public swipe" });
  await api(request, "POST", `/study/${study.id}/units`, {
    units: Array.from({ length: count }, (_, i) => ({
      externalId: `h${i + 1}`,
      data: { headline: `Headline ${i + 1}` },
    })),
  });
  const options = [
    { value: "negative", label: "Bad news" },
    { value: "positive", label: "Good news" },
  ];
  await deployDesign(request, study.id, {
    public: { title: "Good news, bad news" },
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        children: [
          { type: "layout", template: "# $unit.headline" },
          {
            type: "question",
            name: "sentiment",
            variable: { type: "swipe", question: "Is this headline good news or bad news?", options },
          },
        ],
      },
    ],
  });
  return { study, link: await studyLink(request, study) };
}

export async function answers(request: APIRequestContext, studyId: number): Promise<AnnotationRow[]> {
  return (await api<{ annotations: AnnotationRow[] }>(request, "GET", `/study/${studyId}/annotations?limit=10000`))
    .annotations;
}

/** The study's coder sessions, with their progress. */
export async function coders(request: APIRequestContext, studyId: number): Promise<CoderProgress[]> {
  return list<CoderProgress>(request, `/study/${studyId}/sessions`);
}

/**
 * Makes coders who sign in of a study by name, with an email address each
 * (`coderEmail`). Returns their ids (random) by
 * name: what a coder set (`coder_set`) holds.
 */
export async function addCoders(
  request: APIRequestContext,
  studyId: number,
  names: string[],
): Promise<Record<string, string>> {
  const made = await api<{ coders: { coder: string; name?: string | null }[] }>(
    request,
    "POST",
    `/study/${studyId}/coders`,
    { coders: names.map((name) => ({ name, email: coderEmail(name) })) },
  );
  return Object.fromEntries(made.coders.map((c) => [c.name!, c.coder]));
}

/** The address coder `name` signs in with (`addCoders`). */
export const coderEmail = (name: string) => `${name.toLowerCase()}@example.org`;

/** Signs the page's browser in as coder `name` (the test server's development login). */
export async function signIn(page: Page, name: string): Promise<void> {
  const res = await page.request.post("/api/auth/dev-login", {
    headers: { "x-annotinder": "1", "content-type": "application/json" },
    data: JSON.stringify({ email: coderEmail(name) }),
  });
  expect(res.ok(), `development login: ${res.status()}`).toBe(true);
}

/** Joins a team's study as the signed-in coder, as **Join** on the join screen does (`POST /coder/join`). */
export async function joinStudy(page: Page, deployment: string): Promise<void> {
  const res = await page.request.post("/api/coder/join", {
    headers: { "x-annotinder": "1", "content-type": "application/json" },
    data: JSON.stringify({ deployment }),
  });
  expect(res.ok(), `joining: ${res.status()}`).toBe(true);
}

/** Opens a team's study as a signed-in coder who hasn't joined yet, and presses Join on the join screen. */
export async function openAndJoin(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

/** The coding page of a study's one link. */
export async function studyLink(request: APIRequestContext, study: { id: number; publicId: string }): Promise<string> {
  const [link] = await list<{ secret: string }>(request, `/study/${study.id}/links`);
  return `/code/${study.publicId}?link=${link.secret}`;
}

/** A study's named coders' ids, by name. */
export async function coderIds(request: APIRequestContext, studyId: number): Promise<Record<string, string>> {
  const { coders } = await api<{ coders: { coder: string; name?: string | null }[] }>(
    request,
    "GET",
    `/study/${studyId}/coders?details=true`,
  );
  return Object.fromEntries(coders.flatMap((c) => (c.name ? [[c.name, c.coder]] : [])));
}

/** Waits until the coding screen shows this question. */
export async function question(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.getByText(text).first()).toBeVisible();
}

/** Opens one of the coding screen's user menu items (`Settings`, `Stop for now`, `Stop for good`). */
export async function userMenu(page: Page, item: string): Promise<void> {
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: new RegExp(`^${item}`) }).click();
}

/** Chooses a shortcut style in the coder's settings (`Fast type`, `Numpad`, ...). */
export async function shortcutStyle(page: Page, name: string): Promise<void> {
  await userMenu(page, "Settings");
  await page.getByRole("button", { name: /^Shortcut style/ }).click();
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
  await page.keyboard.press("Escape");
}

/** In the New study dialog: names the study, chooses who its coders are (a team or a crowd), and creates it. */
export async function createStudy(page: Page, name: string, kind: StudyKind = "team"): Promise<void> {
  await page.getByPlaceholder(/Sentiment Analysis/).fill(name);
  await page.getByRole("radio", { name: new RegExp(`^A ${kind}`) }).check();
  await page.getByRole("button", { name: "Create study" }).click();
}
