import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { AnnotationRow, CoderProgress, StudyResponse } from "@annotinder/contracts";

/** The researcher API, as the development user (the test server takes development auth headers). */
export const DEV_HEADERS = {
  "x-dev-role": "ADMIN",
  "x-dev-email": "dev@example.com",
  "content-type": "application/json",
};

type TestInvite = { mode: "coders" } | { mode: "crowd"; participantParam?: object; maxCoders?: number };
type TestDesign = { session?: { invite?: TestInvite } & Record<string, unknown> };

/** The study's who codes from a test's invite (the Coders page's choice). */
const whoCodes = (invite: TestInvite) => {
  const { mode, ...crowd } = invite;
  return mode === "coders" ? { coderKind: "expert" } : { coderKind: "crowd", crowd };
};

/** A design a test writes, without the `invite` its session may have: who codes is the study's. */
function withoutInvite<T extends TestDesign>(design: T): { design: T; invite?: TestInvite } {
  const { invite, ...session } = design.session ?? {};
  return { design: { ...design, session }, invite };
}

/**
 * Before a test's design is saved: who codes, as the test's design says it
 * (`session.invite`), else a crowd (one open link) when the study hasn't
 * chosen. Deploying needs the choice.
 */
async function chooseWhoCodes(request: APIRequestContext, path: string, invite: TestInvite | undefined) {
  const study = (await (await request.fetch(`/api${path}`, { headers: DEV_HEADERS })).json()) as StudyResponse;
  if (!invite && study.coderKind !== null) return;
  const res = await request.fetch(`/api${path}`, {
    method: "PUT",
    headers: DEV_HEADERS,
    data: JSON.stringify({ name: study.name, ...whoCodes(invite ?? { mode: "crowd" }) }),
  });
  expect(res.ok(), `who codes: ${res.status()} ${await res.text()}`).toBe(true);
}

export async function api<T>(request: APIRequestContext, method: string, path: string, data?: unknown): Promise<T> {
  const items = (data as { items?: unknown })?.items;
  const newDesign = method === "POST" && /^\/study\/\d+\/design$/.test(path) && Array.isArray(items);
  const recipeDesign = (data as { design?: TestDesign })?.design;
  let body = data;
  if (newDesign) {
    const { design, invite } = withoutInvite(data as TestDesign);
    await chooseWhoCodes(request, path.replace(/\/design$/, ""), invite);
    // A design's top-level end items go in a branch
    body = {
      ...design,
      items: (items as unknown[]).map((i) =>
        (i as { type?: string }).type === "end" ? { type: "branch", condition: { script: "true" }, children: [i] } : i,
      ),
    };
  } else if (method === "POST" && path === "/study/from-recipe" && recipeDesign) {
    const { design, invite } = withoutInvite(recipeDesign);
    body = { ...whoCodes(invite ?? { mode: "crowd" }), ...(data as object), design };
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
  const [link] = await list<{ secret: string }>(request, `/study/${study.id}/links`);
  return { study, link: `/code/${study.publicId}?link=${link.secret}` };
}

/**
 * The swipe example (expert coders) with a new coder, dana, who has carla's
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
  return example;
}

/** A crowd's study (one open link) with the swipe example's question, on `count` headlines. */
export async function crowdSwipe(
  request: APIRequestContext,
  count = 5,
): Promise<{ study: StudyResponse; link: string }> {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Crowd swipe" });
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
  const design = await api<{ id: number }>(request, "POST", `/study/${study.id}/design`, {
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
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: design.id });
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
 * Makes expert coders of a study by name, with an email address each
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

/** The address expert coder `name` signs in with (`addCoders`). */
export const coderEmail = (name: string) => `${name.toLowerCase()}@example.org`;

/** Signs the page's browser in as expert coder `name` (the test server's development login). */
export async function signIn(page: Page, name: string): Promise<void> {
  const res = await page.request.post("/api/auth/dev-login", {
    headers: { "x-annotinder": "1", "content-type": "application/json" },
    data: JSON.stringify({ email: coderEmail(name) }),
  });
  expect(res.ok(), `development login: ${res.status()}`).toBe(true);
}

/** The coding page of a study's one link. */
export async function studyLink(request: APIRequestContext, study: { id: number; publicId: string }): Promise<string> {
  const [link] = await list<{ secret: string }>(request, `/study/${study.id}/links`);
  return `/code/${study.publicId}?link=${link.secret}`;
}

/** A study's expert coders' ids, by name. */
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

/** Chooses a shortcut style in the coding screen's keyboard menu (`Fast type`, `Numpad`, ...). */
export async function shortcutStyle(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await page.getByRole("button", { name: /^Shortcut style/ }).click();
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
  await page.keyboard.press("Escape");
}

/** In the Create New Study dialog: names the study and creates it. */
export async function createStudy(page: Page, name: string): Promise<void> {
  await page.getByPlaceholder(/Sentiment Analysis/).fill(name);
  await page.getByRole("button", { name: "Create Study" }).click();
}
