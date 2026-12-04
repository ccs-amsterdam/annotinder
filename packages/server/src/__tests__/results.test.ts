import { beforeEach, describe, expect, it } from "vitest";
import {
  CoderUnitsSchema,
  ResultsAgreementSchema,
  ResultsAnswersSchema,
  ResultsCodersSchema,
  ResultsUnitSchema,
  ResultsUnitsSchema,
  StudyResponseSchema,
  type ResultsAgreement,
  type ResultsAnswers,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { emptyDb } from "./testDb.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import type { ApiScope } from "@annotinder/contracts";
import { sql } from "drizzle-orm";

// The results views (contracts results.ts): counts and agreement, on studies
// made from the examples, whose example coders have answers.

let db: Db;
let app: ReturnType<typeof createApp>;
const headers = { "content-type": "application/json", "x-dev-role": "ADMIN", "x-dev-email": "r@uni.nl" };

beforeEach(async () => {
  db = await emptyDb();
  app = createApp(db, { devMode: true });
});

/** The study's coders' names, by id. */
async function coderNames(study: number): Promise<Record<string, string>> {
  const res = await app.request(`/api/study/${study}/coders?details=true`, { headers });
  const { coders } = (await res.json()) as { coders: { coder: string; name: string }[] };
  return Object.fromEntries(coders.map((c) => [c.coder, c.name]));
}

async function example(id: string): Promise<number> {
  const res = await app.request("/api/study/from-example", {
    method: "POST",
    headers,
    body: JSON.stringify({ example: id }),
  });
  expect(res.status).toBe(201);
  return StudyResponseSchema.parse(await res.json()).id;
}

async function get<T>(path: string, schema: { parse: (v: unknown) => T }): Promise<T> {
  const res = await app.request(`/api${path}`, { headers });
  expect(res.status).toBe(200);
  return schema.parse(await res.json());
}

const answers = (studyId: number): Promise<ResultsAnswers> =>
  get(`/study/${studyId}/results/answers`, ResultsAnswersSchema);
const agreement = (studyId: number): Promise<ResultsAgreement> =>
  get(`/study/${studyId}/results/agreement`, ResultsAgreementSchema);

describe("results", () => {
  it("count the answers per question and value; a scale per item", async () => {
    const survey = await answers(await example("simple-survey"));
    const byName = (q: string, item: string | null = null) =>
      survey.questions.find((x) => x.question === q && x.item === item)!;
    expect(byName("sources")).toMatchObject({ loop: null, type: "nominal", answered: 3 });
    // Several answers: each counts
    expect(byName("sources").counts.reduce((sum, c) => sum + c.count, 0)).toBeGreaterThan(3);
    expect(byName("social_platform")).toMatchObject({ answered: 1, skipped: 2 });
    expect(byName("trust", "tv").counts.reduce((sum, c) => sum + c.count, 0)).toBe(3);

    const swipe = await answers(await example("swipe-sentiment"));
    const [sentiment] = swipe.questions;
    expect(sentiment).toMatchObject({ question: "sentiment", loop: "loop_1", answered: 30 });
    expect(sentiment.counts.reduce((sum, c) => sum + c.count, 0)).toBe(30);
  });

  it("measure agreement on unit-loop questions, with each coder's agreement with the others", async () => {
    const study = await example("swipe-sentiment");
    const [sentiment] = (await agreement(study)).questions;
    expect(sentiment).toMatchObject({ question: "sentiment", metric: "nominal", units: 5 });
    expect(sentiment.alpha).toBeCloseTo(0.611, 3);
    const names = await coderNames(study);
    expect(sentiment.coders.map((c) => names[c.coder!]).sort()).toEqual([
      "Example coder 1",
      "Example coder 2",
      "Example coder 3",
    ]);
    // Survey questions (outside loops) have none
    expect((await agreement(await example("simple-survey"))).questions).toEqual([]);
  });

  it("measure span agreement per label, over the words of each text", async () => {
    const rows = (await agreement(await example("actor-spans"))).questions;
    expect(rows.map((r) => r.option)).toEqual(["person", "organisation"]);
    expect(rows[0]).toMatchObject({ alpha: 1, percent: 1 });
    // One coder marked a word as an organisation that the other didn't
    expect(rows[1].alpha).toBeGreaterThan(0.5);
    expect(rows[1].alpha).toBeLessThan(1);
    expect(rows[1].units).toBe(rows[0].units);
  });

  it("list units several coders answered, most disagreement first, and show one with every coder's answers", async () => {
    const study = await example("swipe-sentiment");
    const { units } = await get(`/study/${study}/results/units`, ResultsUnitsSchema);
    expect(units).toHaveLength(5);
    expect(units.every((u) => u.coders === 3 && u.loop === "loop_1")).toBe(true);
    const sorted = [...units].sort((a, b) => b.disagreement - a.disagreement);
    expect(units.map((u) => u.disagreement)).toEqual(sorted.map((u) => u.disagreement));
    // Three coders: all the same (0), two of three alike (2/3 of pairs differ), or all different (1)
    for (const u of units) expect([0, 2 / 3, 1].some((d) => Math.abs(d - u.disagreement) < 1e-9)).toBe(true);

    const unit = await get(`/study/${study}/results/units/${units[0].unitId}`, ResultsUnitSchema);
    expect(unit.externalId).toBe(units[0].externalId);
    const names = await coderNames(study);
    expect(unit.answers.map((a) => names[a.coder!]).sort()).toEqual([
      "Example coder 1",
      "Example coder 2",
      "Example coder 3",
    ]);
    expect(unit.versions).toHaveLength(1);
    expect(unit.versions[0].data).toHaveProperty("headline");
    const other = await example("actor-spans");
    expect((await app.request(`/api/study/${other}/results/units/${units[0].unitId}`, { headers })).status).toBe(404);
    // A key needs both the units' data and the answers for it; the list needs neither
    const user = await ensureUser(db, "r@uni.nl");
    for (const scopes of [
      ["studies:read", "results:read"],
      ["studies:read", "units:read"],
    ] satisfies ApiScope[][]) {
      const { key } = await createApiKey(db, user.id, { label: "R", scopes });
      const auth = { authorization: `Bearer ${key}` };
      expect(
        (await app.request(`/api/study/${study}/results/units/${units[0].unitId}`, { headers: auth })).status,
      ).toBe(403);
      expect((await app.request(`/api/study/${study}/results/units`, { headers: auth })).status).toBe(200);
    }
    const { key } = await createApiKey(db, user.id, {
      label: "R",
      scopes: ["studies:read", "units:read", "results:read"],
    });
    const both = { authorization: `Bearer ${key}` };
    expect((await app.request(`/api/study/${study}/results/units/${units[0].unitId}`, { headers: both })).status).toBe(
      200,
    );
  });

  it("filter answers, unit versions and units by the researcher's unit ids and by unit version ids", async () => {
    const study = await example("swipe-sentiment");
    const list = async <T>(path: string, field: string) => {
      const res = await app.request(`/api${path}`, { headers });
      expect(res.status, await res.clone().text()).toBe(200);
      return ((await res.json()) as Record<string, T[]>)[field]!;
    };
    type Row = { externalId: string | null; unitVersionId: number | null };
    const all = await list<Row>(`/study/${study}/annotations?limit=10000`, "annotations");
    const [a, b] = [...new Set(all.flatMap((r) => (r.externalId ? [r.externalId] : [])))];
    const two = await list<Row>(`/study/${study}/annotations?units=${a}&units=${b}`, "annotations");
    expect(two.length).toBe(all.filter((r) => r.externalId === a || r.externalId === b).length);
    expect(new Set(two.map((r) => r.externalId))).toEqual(new Set([a, b]));
    const version = two.find((r) => r.externalId === a)!.unitVersionId!;
    const onVersion = await list<Row>(`/study/${study}/annotations?unitVersions=${version}`, "annotations");
    expect(onVersion.length).toBeGreaterThan(0);
    expect(onVersion.every((r) => r.unitVersionId === version)).toBe(true);
    // Both: a row matches both; unknown ids match nothing
    expect(await list(`/study/${study}/annotations?units=${b}&unitVersions=${version}`, "annotations")).toEqual([]);
    expect(await list(`/study/${study}/annotations?units=no-such-unit`, "annotations")).toEqual([]);

    const versions = await list<{ id: number; externalId: string }>(
      `/study/${study}/unit-versions?units=${a}&units=${b}`,
      "versions",
    );
    expect(new Set(versions.map((v) => v.externalId))).toEqual(new Set([a, b]));
    expect(
      (await list<{ id: number }>(`/study/${study}/unit-versions?unitVersions=${version}`, "versions")).map(
        (v) => v.id,
      ),
    ).toEqual([version]);
    const page = await app.request(`/api/study/${study}/units/page?units=${a}&units=no-such-unit`, { headers });
    expect(await page.json()).toMatchObject({ total: 1, units: [{ externalId: a }] });

    // At most 200 values per filter
    const many = Array.from({ length: 201 }, (_, i) => `units=u${i}`).join("&");
    expect((await app.request(`/api/study/${study}/annotations?${many}`, { headers })).status).toBe(400);
  });

  it("give answers' spans without their text, which quotes the unit, to a key without units:read", async () => {
    const study = await example("actor-spans");
    const user = await ensureUser(db, "r@uni.nl");
    const slicesWith = async (scopes: ApiScope[]) => {
      const { key } = await createApiKey(db, user.id, { label: "R", scopes });
      const res = await app.request(`/api/study/${study}/annotations?limit=10000`, {
        headers: { authorization: `Bearer ${key}` },
      });
      const { annotations } = (await res.json()) as {
        annotations: { value: { spans?: { slices: { offset: number; length: number; text: string }[] }[] } }[];
      };
      return annotations.flatMap((r) => (r.value.spans ?? []).flatMap((s) => s.slices));
    };
    const withText = await slicesWith(["studies:read", "units:read", "results:read"]);
    expect(withText.length).toBeGreaterThan(0);
    expect(withText.every((sl) => sl.text.length > 0)).toBe(true);
    const without = await slicesWith(["studies:read", "results:read"]);
    expect(without.map((sl) => [sl.offset, sl.length])).toEqual(withText.map((sl) => [sl.offset, sl.length]));
    expect(without.every((sl) => sl.text === "")).toBe(true);
  });

  it("per coder: units, median time per unit, practice tries", async () => {
    const { coders } = await get(`/study/${await example("swipe-sentiment")}/results/coders`, ResultsCodersSchema);
    expect(coders.map((c) => c.units)).toEqual([10, 10, 10]);
    for (const c of coders) expect(c.medianUnitSeconds === null || c.medianUnitSeconds > 0).toBe(true);
  });

  it("list per coder id the units they answered (kept with them when redistributing) and were only sent", async () => {
    const study = await example("swipe-sentiment");
    const { coders } = await get(`/study/${study}/coders/units`, CoderUnitsSchema);
    const names = await coderNames(study);
    expect(coders.map((c) => names[c.coder]).sort()).toEqual(["Example coder 1", "Example coder 2", "Example coder 3"]);
    expect(coders.every((c) => c.coded.length === 10 && c.served.length === 0)).toBe(true);
  });

  it("answer a repeated request with 304 while the study is unchanged", async () => {
    const study = await example("swipe-sentiment");
    const first = await app.request(`/api/study/${study}/results/answers`, { headers });
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^"answers-[0-9a-f]+"$/);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    const again = await app.request(`/api/study/${study}/results/answers`, {
      headers: { ...headers, "if-none-match": `W/${etag}` },
    });
    expect(again.status).toBe(304);
    // Another view has its own tag
    const agreement = await app.request(`/api/study/${study}/results/agreement`, {
      headers: { ...headers, "if-none-match": etag },
    });
    expect(agreement.status).toBe(200);
  });

  it("leave out answers a researcher reset", async () => {
    const study = await example("swipe-sentiment");
    await db.execute(sql`UPDATE annotation_values SET retired_at = now() WHERE study_id = ${study}`);
    expect((await answers(study)).questions[0].answered).toBe(0);
    expect((await agreement(study)).questions[0]).toMatchObject({ alpha: null, units: 0 });
  });
});
