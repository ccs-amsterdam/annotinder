import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.js";
import { emptyDb, PUBLIC_LINK_RULES, query } from "./testDb.js";
import { createApp } from "../app.js";
import { DbStore } from "../runtime/dbStore.js";
import { HttpError } from "../shared/http.js";
import {
  DESIGN_FORMAT_VERSION,
  ServerInfoSchema,
  setCells,
  splitDesignItems,
  type DesignItem,
  type VariableValue,
  SOURCE_URL,
} from "@annotinder/contracts";
import { CLIENT_VERSION } from "../version.js";

let db: Db;
let app: ReturnType<typeof createApp>;

const adminHeaders = { "content-type": "application/json", "x-dev-role": "ADMIN" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper: bodies are inspected loosely
async function json(res: Response): Promise<any> {
  return res.json();
}

beforeEach(async () => {
  db = await emptyDb();
  app = createApp(db, { devMode: true });
});

async function createStudy(name = "Test study", kind = "crowd") {
  const res = await app.request("/api/study", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ name, kind }),
  });
  expect(res.status).toBe(201);
  return res.json() as Promise<{ id: number; name: string; kind: string }>;
}

describe("responses", () => {
  it("are gzipped for clients that accept it", async () => {
    for (let i = 0; i < 20; i++) await createStudy(`Study number ${i}`);
    const zipped = await app.request("/api/study", { headers: { ...adminHeaders, "accept-encoding": "gzip" } });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");
    const plain = await app.request("/api/study", { headers: adminHeaders });
    expect(plain.headers.get("content-encoding")).toBeNull();
    expect((await json(plain)).studies.length).toBe(20);
  });
});

describe("study routes", () => {
  it("creates and fetches a study", async () => {
    const study = await createStudy("My study");
    const res = await app.request(`/api/study/${study.id}`, { headers: adminHeaders });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.name).toBe("My study");
  });

  it("allows creating multiple studies and lists them", async () => {
    const study1 = await createStudy("First");
    const study2 = await createStudy("Second");
    const res = await app.request("/api/study", { headers: adminHeaders });
    expect(res.status).toBe(200);
    const { studies } = (await json(res)) as { studies: { id: number; name: string }[] };
    expect(studies.map((j) => j.id).sort()).toEqual([study1.id, study2.id].sort());
  });

  it("lists are objects that can be read in pages: limit, and after with the next of the page before", async () => {
    const ids: number[] = [];
    for (const name of ["a", "b", "c", "d", "e"]) ids.push((await createStudy(name)).id);
    // The studies come newest first
    ids.reverse();
    const list = async (query = "") => {
      const res = await app.request(`/api/study${query}`, { headers: adminHeaders });
      return { status: res.status, body: (await json(res)) as { studies: { id: number }[]; next?: number } };
    };
    // Whole, without next
    const whole = (await list()).body;
    expect(whole.studies.map((s) => s.id)).toEqual(ids);
    expect(whole).not.toHaveProperty("next");
    // In pages of two
    const first = (await list("?limit=2")).body;
    expect(first).toMatchObject({ studies: [{ id: ids[0] }, { id: ids[1] }], next: ids[1] });
    const second = (await list(`?limit=2&after=${first.next}`)).body;
    expect(second).toMatchObject({ studies: [{ id: ids[2] }, { id: ids[3] }], next: ids[3] });
    const last = (await list(`?limit=2&after=${second.next}`)).body;
    expect(last.studies.map((s) => s.id)).toEqual([ids[4]]);
    expect(last).not.toHaveProperty("next");
    // A page that ends the list exactly has no next
    expect((await list(`?limit=1&after=${ids[3]}`)).body).not.toHaveProperty("next");
    // What the request can't ask
    expect((await list("?limit=0")).status).toBe(400);
    expect((await list("?limit=10001")).status).toBe(400);
    expect((await list("?after=x")).status).toBe(400);
    // After an id that is no study (one deleted since): the ones older than it
    expect((await list(`?after=${ids[0]! + 1}`)).body.studies.map((s) => s.id)).toEqual(ids);
  });

  it("every list that grows with a study is such an object", async () => {
    const study = await createStudy("Lists");
    for (const [path, key] of [
      ["/design", "versions"],
      ["/units", "units"],
      ["/links", "links"],
      ["/sessions", "sessions"],
      ["/devices", "devices"],
    ]) {
      const res = await app.request(`/api/study/${study.id}${path}?limit=5`, { headers: adminHeaders });
      expect(res.status, path).toBe(200);
      expect(await json(res), path).toEqual({ [key]: [] });
    }
    // The coders come with the units no coder has in their set
    const coders = await app.request(`/api/study/${study.id}/coders?limit=5`, { headers: adminHeaders });
    expect(await json(coders)).toEqual({ coders: [], unassigned: { live: null, draft: 0 } });
    const users = await app.request("/api/admin/users?limit=1", { headers: adminHeaders });
    expect(Object.keys(await json(users))).toContain("users");
  });

  it("PUT keeps what is left out: an archived study stays archived when it is renamed", async () => {
    const study = await createStudy();
    const put = async (body: object) =>
      json(
        await app.request(`/api/study/${study.id}`, {
          method: "PUT",
          headers: adminHeaders,
          body: JSON.stringify(body),
        }),
      );
    expect((await put({ name: "Old", archived: true })).archived).toBe(true);
    expect(await put({ name: "Renamed" })).toMatchObject({ name: "Renamed", archived: true });
    expect((await put({ name: "Renamed", archived: false })).archived).toBe(false);
  });

  describe("a team or a crowd", () => {
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      children: [
        { type: "layout", template: "" },
        { type: "question", name: "q1", variable: { type: "confirm", question: "?" } },
      ],
    };
    const call = (method: string, path: string, body?: object) =>
      app.request(`/api/study/${path}`, { method, headers: adminHeaders, body: body && JSON.stringify(body) });
    const read = async (path: string) => json(await call("GET", path));
    const postDesign = async (studyId: number) => json(await call("POST", `${studyId}/design`, { items: [loop] }));
    const deploy = (studyId: number, designVersionId: number) =>
      call("PUT", `${studyId}/deployment`, { designVersionId, units: true });
    const create = (body: object) =>
      app.request("/api/study", { method: "POST", headers: adminHeaders, body: JSON.stringify(body) });
    /** Saves the study's settings (PUT study, as Settings does). */
    const save = (studyId: number, settings: object) => call("PUT", `${studyId}`, { name: "Settings", ...settings });

    it("is chosen when a study is made, and fixed: PUT refuses it", async () => {
      expect((await create({ name: "Unsaid" })).status).toBe(400);
      const team = await json(await create({ name: "Team", kind: "team" }));
      expect(team).toMatchObject({ kind: "team", maxCoders: null, participantParam: null });
      expect(await read(`${team.id}/distribution`)).toEqual({ draft: { mode: "own" }, deployed: null, setUp: false });
      const crowd = await json(await create({ name: "Crowd", kind: "crowd" }));
      expect(await read(`${crowd.id}/distribution`)).toEqual({ draft: { mode: "all" }, deployed: null, setUp: false });
      const refused = await save(team.id, { kind: "crowd" });
      expect(refused.status).toBe(400);
      expect(await read(`${team.id}`)).toMatchObject({ kind: "team" });
    });

    it("a crowd's link may carry a participant id; both kinds may have a most coders", async () => {
      const crowd = await createStudy("Crowd");
      const settings = { participantParam: { param: "PID" }, maxCoders: 50 };
      expect(await json(await save(crowd.id, settings))).toMatchObject(settings);
      // Left out: kept; null: none
      expect(await json(await save(crowd.id, {}))).toMatchObject(settings);
      expect(await json(await save(crowd.id, { participantParam: null }))).toMatchObject({ participantParam: null });
      const team = await createStudy("Team", "team");
      expect((await save(team.id, { maxCoders: 5 })).status).toBe(200);
      expect((await save(team.id, { participantParam: { param: "PID" } })).status).toBe(400);
      expect((await create({ name: "Team", kind: "team", participantParam: { param: "PID" } })).status).toBe(400);
    });

    it("coders get units the kind's ways: a team's assigned or divided, a crowd's all or divided", async () => {
      const divided = { mode: "divided", divide: { codersPerUnit: { min: 2 } } };
      expect((await create({ name: "Team", kind: "team", distribution: { mode: "all" } })).status).toBe(400);
      expect((await create({ name: "Crowd", kind: "crowd", distribution: { mode: "own" } })).status).toBe(400);
      const team = await json(await create({ name: "Team", kind: "team", distribution: divided }));
      expect(await read(`${team.id}/distribution`)).toEqual({ draft: divided, deployed: null, setUp: true });
      expect((await call("PUT", `${team.id}/distribution`, { distribution: { mode: "own" } })).status).toBe(200);
      expect((await call("PUT", `${team.id}/distribution`, { distribution: { mode: "all" } })).status).toBe(400);
      const crowd = await createStudy("Crowd");
      expect((await call("PUT", `${crowd.id}/distribution`, { distribution: { mode: "own" } })).status).toBe(400);
    });

    it("units uploaded before any design start a design without settings", async () => {
      const study = await createStudy("First units");
      const units = [{ externalId: "u1", data: { text: "A text" } }];
      expect((await call("POST", `${study.id}/units`, { units })).status).toBe(201);
      const { versions } = await read(`${study.id}/design`);
      expect(versions).toHaveLength(1);
      expect((await read(`${study.id}/design/${versions[0].id}`)).session).toEqual({});
    });

    it("the researchers add a team's coders, not a crowd's", async () => {
      const crowd = await createStudy("Crowd");
      const coders = [{ name: "anna", email: "anna@example.org" }];
      expect((await call("POST", `${crowd.id}/coders`, { coders })).status).toBe(400);
    });

    it("a team's coders get their own units at the first deploy", async () => {
      const study = await createStudy("Own units", "team");
      const units = ["u1", "u2"].map((externalId) => ({ externalId, data: { text: "A text" } }));
      expect((await call("POST", `${study.id}/units`, { units })).status).toBe(201);
      const coders = [
        { name: "anna", email: "anna@example.org" },
        { name: "bob", email: "bob@example.org" },
      ];
      const made = await call("POST", `${study.id}/coders`, { coders });
      expect(made.status).toBe(201);
      const [anna, bob] = (await json(made)).coders.map((c: { coder: string }) => c.coder);
      const ids = (await read(`${study.id}/units`)).units.map((u: { id: number }) => u.id);
      const sets = [
        { name: anna, unitIds: [ids[0]] },
        { name: bob, unitIds: [ids[1]] },
      ];
      expect((await call("PUT", `${study.id}/sets/coder_set`, { sets })).status).toBe(200);
      expect((await deploy(study.id, (await postDesign(study.id)).id)).status).toBe(200);
      const listed = (await read(`${study.id}/coders?details=true`)).coders;
      expect(listed.find((c: { name: string }) => c.name === "anna")).toMatchObject({
        email: "anna@example.org",
        assigned: 1,
        joinedBy: "invited",
        blockedAt: null,
      });
    });
  });

  it("rejects study access without a role header", async () => {
    const study = await createStudy();
    const res = await app.request(`/api/study/${study.id}`);
    expect(res.status).toBe(401);
  });

  it("ignores development headers sent by another website", async () => {
    const study = await createStudy();
    const headers = { ...adminHeaders, "sec-fetch-site": "cross-site" };
    expect((await app.request(`/api/study/${study.id}`, { headers })).status).toBe(401);
  });
});

describe("codebook routes", () => {
  it("stores a design version's format: the current one, converting an older one; never a newer one", async () => {
    const study = await createStudy();
    const save = (method: string, path: string, body: object) =>
      app.request(`/api/study/${study.id}/design${path}`, {
        method,
        headers: adminHeaders,
        body: JSON.stringify({ items: [], ...body }),
      });
    const made = await json(await save("POST", "", {}));
    expect(made.formatVersion).toBe(DESIGN_FORMAT_VERSION);
    expect((await json(await save("PUT", `/${made.id}`, { note: "again" }))).formatVersion).toBe(DESIGN_FORMAT_VERSION);
    // A design of AnnoTinder 0.9 (format 1) is converted (contracts design/upgrade.ts), also on PUT
    const old = { formatVersion: 1, session: { urlParams: [{ name: "email" }] } };
    for (const saved of [await save("POST", "", old), await save("PUT", `/${made.id}`, old)])
      expect(await json(saved)).toMatchObject({
        formatVersion: DESIGN_FORMAT_VERSION,
        session: { urlParams: [{ name: "email_param", param: "email" }] },
      });
    const newer = { formatVersion: DESIGN_FORMAT_VERSION + 1 };
    expect((await save("POST", "", newer)).status).toBe(400);
    expect((await save("PUT", `/${made.id}`, newer)).status).toBe(400);
    const recipe = await app.request("/api/study/from-recipe", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ name: "r", design: { items: [], ...newer } }),
    });
    expect(recipe.status).toBe(400);
  });

  it("saves drafts with issues, but only publishes valid design versions", async () => {
    const study = await createStudy();
    const validItems: DesignItem[] = [
      {
        type: "unit_loop",
        id: "loop_1",
        label: "loop",
        units: {},
        children: [
          { type: "layout", template: "" },
          { type: "question", name: "q1", variable: { type: "confirm", question: "Confirm?" } },
        ],
      },
    ];
    const post = (items: unknown) =>
      app.request(`/api/study/${study.id}/design`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ items }),
      });
    const publish = (designVersionId: number) =>
      app.request(`/api/study/${study.id}/deployment`, {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ designVersionId }),
      });

    // Work in progress: a span question outside a loop
    const bad = await post([
      {
        type: "question",
        name: "q1",
        variable: { type: "span", question: "?", fields: ["text"], options: [{ value: "x" }] },
      },
    ]);
    expect(bad.status).toBe(201);
    const draft = await json(bad);
    expect(draft).toMatchObject({ valid: false, revision: 1, updatedBy: "dev@localhost", immutable: false });
    const refused = await publish(draft.id);
    expect(refused.status).toBe(400);
    expect((await json(refused)).deployIssues[0].params.issues.length).toBeGreaterThan(0);

    expect((await post("not a list")).status).toBe(400);

    const good = await json(await post(validItems));
    expect(good.valid).toBe(true);
    expect((await publish(good.id)).status).toBe(200);
  });

  it("refuses a save based on an older revision", async () => {
    const study = await createStudy();
    const items = [{ type: "question", name: "q", variable: { type: "confirm", question: "?" } }];
    const draft = await json(
      await app.request(`/api/study/${study.id}/design`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ items }),
      }),
    );
    const put = (revision: number | undefined, headers = adminHeaders) =>
      app.request(`/api/study/${study.id}/design/${draft.id}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ items, revision }),
      });

    // Jane saves first (revision 1 -> 2)
    const jane = { ...adminHeaders, "x-dev-email": "jane@uni.nl" };
    expect((await json(await put(1, jane))).revision).toBe(2);
    // Our edits were based on revision 1
    const stale = await put(1);
    expect(stale.status).toBe(409);
    expect(await json(stale)).toMatchObject({ code: "design_conflict", updatedBy: "jane@uni.nl", revision: 2 });
    // Overwrite on purpose: without a revision, or with the current one
    expect((await json(await put(2))).revision).toBe(3);
    expect((await json(await put(undefined))).revision).toBe(4);
  });
});

describe("units: fields and pages", () => {
  it("takes columns named answer_<x> or feedback_<x> like any other", async () => {
    const study = await createStudy();
    const upload = (data: object) =>
      app.request(`/api/study/${study.id}/units`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ units: [{ externalId: "u1", data }], overwrite: true }),
      });
    expect((await upload({ text: "a", answer_text: "b", feedback_other: "?" })).status).toBe(201);
  });

  async function upload(studyId: number, units: object[], overwrite = false) {
    return app.request(`/api/study/${studyId}/units`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units, overwrite }),
    });
  }

  it("takes a new column of links as image, audio or video when the upload says so, and checks every link", async () => {
    const study = await createStudy();
    const post = (body: object) =>
      app.request(`/api/study/${study.id}/units`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify(body),
      });
    const fieldsGiven = [
      { name: "clip", type: "audio" },
      { name: "n", type: "video" }, // not text: its values decide
    ];
    const bad = await post({
      units: [{ externalId: "u1", data: { clip: "http://x.org/a.mp3", n: 1 } }],
      fields: fieldsGiven,
    });
    expect(bad.status).toBe(400);
    expect((await json(bad)).error).toBe(
      `Unit 'u1': Field 'clip' is audio: "http://x.org/a.mp3" isn't an https:// link`,
    );
    const good = await post({
      units: [{ externalId: "u1", data: { clip: "https://x.org/a.mp3", n: 1 } }],
      fields: fieldsGiven,
    });
    expect(good.status).toBe(201);
    const fields = await json(await app.request(`/api/study/${study.id}/units/fields`, { headers: adminHeaders }));
    expect(fields).toEqual([
      { name: "clip", type: "audio" },
      { name: "n", type: "number" },
    ]);
    // Retyped to text and back: the values stay; to video, a link fits too
    const retype = (type: string) =>
      app.request(`/api/study/${study.id}/units/fields`, {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({
          fields: [
            { name: "clip", type },
            { name: "n", type: "number" },
          ],
        }),
      });
    expect((await retype("text")).status).toBe(200);
    expect((await retype("video")).status).toBe(200);
    expect((await retype("number")).status).toBe(400);
    await post({ units: [{ externalId: "u2", data: { clip: null, n: 2 } }] });
    const text = await post({ units: [{ externalId: "u3", data: { clip: "a.mp4", n: 3 } }] });
    expect((await json(text)).error).toMatch(/'clip' is video: "a.mp4" isn't an https:\/\/ link/);
  });

  it("takes the fields from the first upload and checks later ones against them", async () => {
    const study = await createStudy();
    expect((await upload(study.id, [{ externalId: "u1", data: { n: 1, t: "a" } }])).status).toBe(201);
    const fields = await json(await app.request(`/api/study/${study.id}/units/fields`, { headers: adminHeaders }));
    expect(fields).toEqual([
      { name: "n", type: "number" },
      { name: "t", type: "text" },
    ]);

    // wrong type, or a missing field: nothing is stored
    const bad = await upload(study.id, [
      { externalId: "u2", data: { n: 2, t: "b" } },
      { externalId: "u3", data: { n: "3", t: "c" } },
    ]);
    expect(bad.status).toBe(400);
    expect((await json(bad)).error).toMatch(/u3.*'n' is number/);
    expect((await upload(study.id, [{ externalId: "u2", data: { n: 2 } }])).status).toBe(400);
    // a new field needs a valid name
    expect(
      (await json(await upload(study.id, [{ externalId: "u2", data: { n: 2, t: "b", "a b": 1 } }]))).error,
    ).toMatch(/'a b'/);
    const listed = await json(await app.request(`/api/study/${study.id}/units`, { headers: adminHeaders }));
    expect(listed.units).toHaveLength(1);

    // empty values fit any type
    expect((await upload(study.id, [{ externalId: "u2", data: { n: null, t: "b" } }])).status).toBe(201);

    // a later upload may add fields; the units already stored have no value for them
    expect((await upload(study.id, [{ externalId: "u3", data: { n: 3, t: "c", ok: true } }])).status).toBe(201);
    expect(await json(await app.request(`/api/study/${study.id}/units/fields`, { headers: adminHeaders }))).toEqual([
      { name: "n", type: "number" },
      { name: "t", type: "text" },
      { name: "ok", type: "boolean" },
    ]);
  });

  it("resets the fields when all units are deleted", async () => {
    const study = await createStudy();
    const [unit] = await json(await upload(study.id, [{ externalId: "u1", data: { n: 1 } }]));
    await app.request(`/api/study/${study.id}/units/${unit.id}`, { method: "DELETE", headers: adminHeaders });
    expect((await upload(study.id, [{ externalId: "u1", data: { other: "x" } }])).status).toBe(201);
  });

  it("pages units, or a set's units in its order", async () => {
    const study = await createStudy();
    const units = (await json(
      await upload(
        study.id,
        Array.from({ length: 5 }, (_, i) => ({ externalId: `u${i}`, data: { i } })),
      ),
    )) as { id: number }[];
    const put = await app.request(`/api/study/${study.id}/sets/part_set`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({
        sets: [
          { name: "set", unitIds: [units[4].id, units[0].id, units[2].id], ordered: true },
          { name: "other", unitIds: [units[1].id] },
        ],
      }),
    });
    expect(put.status).toBe(200);
    expect(await json(put)).toEqual({
      name: "part_set",
      sets: [
        { name: "other", unitIds: [units[1].id], ordered: false },
        { name: "set", unitIds: [units[4].id, units[0].id, units[2].id], ordered: true },
      ],
    });
    const page = async (query: string) =>
      json(await app.request(`/api/study/${study.id}/units/page?${query}`, { headers: adminHeaders }));

    const all = await page("offset=1&limit=2");
    expect(all.total).toBe(5);
    expect(all.units.map((u: { externalId: string }) => u.externalId)).toEqual(["u1", "u2"]);
    const set = await page("column=part_set&set=set&offset=1&limit=5");
    expect(set.total).toBe(3);
    expect(set.units.map((u: { externalId: string }) => u.externalId)).toEqual(["u0", "u2"]);
    expect(
      (await json(await app.request(`/api/study/${study.id}/overview`, { headers: adminHeaders }))).groups,
    ).toEqual([
      {
        name: "part_set",
        sets: [
          { name: "other", units: 1 },
          { name: "set", units: 3 },
        ],
      },
    ]);
    // Deleted: gone (no codebook uses it)
    expect(
      (await app.request(`/api/study/${study.id}/sets/part_set`, { method: "DELETE", headers: adminHeaders })).status,
    ).toBe(204);
    expect(await json(await app.request(`/api/study/${study.id}/sets`, { headers: adminHeaders }))).toEqual([]);
  });

  it("keeps sets to the study's own units, in the columns with a role and a crowd's group sets, with valid names", async () => {
    const study = await createStudy();
    const other = await createStudy("Other");
    const [mine] = await json(await upload(study.id, [{ externalId: "u1", data: { n: 1 } }]));
    const [theirs] = await json(await upload(other.id, [{ externalId: "u1", data: { n: 1 } }]));
    const put = (group: string, sets: object[]) =>
      app.request(`/api/study/${study.id}/sets/${group}`, {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ sets }),
      });
    expect((await put("part_set", [{ name: "s", unitIds: [mine.id, theirs.id] }])).status).toBe(400);
    expect((await put("part_set", [{ name: "a;b", unitIds: [mine.id] }])).status).toBe(400);
    expect(
      (
        await put("part_set", [
          { name: "s", unitIds: [mine.id] },
          { name: "s", unitIds: [] },
        ])
      ).status,
    ).toBe(400);
    // A column of another name is a group set, by a field's name (also a data field's: sets stand apart); test_set takes the test unit types, one per unit
    expect((await put("1batch", [{ name: "s", unitIds: [mine.id] }])).status).toBe(400);
    expect((await put("n", [{ name: "s", unitIds: [mine.id] }])).status).toBe(200);
    expect((await put("test_set", [{ name: "_check", unitIds: [mine.id] }])).status).toBe(400);
    expect(
      (
        await put("test_set", [
          { name: "check", unitIds: [mine.id] },
          { name: "practice", unitIds: [mine.id] },
        ])
      ).status,
    ).toBe(400);
    expect((await put("part_set", [{ name: "s", unitIds: [mine.id] }])).status).toBe(200);
    expect((await put("test_set", [{ name: "check", unitIds: [mine.id] }])).status).toBe(200);
    expect((await put("batch", [{ name: "s", unitIds: [mine.id] }])).status).toBe(200);
    // Sets are no unit fields
    const fields = await json(await app.request(`/api/study/${study.id}/units/fields`, { headers: adminHeaders }));
    expect(fields).toEqual([{ name: "n", type: "number" }]);
  });

  it("makes a set column from a unit field: each value a set; the field leaves the units' data", async () => {
    const study = await createStudy();
    const units = await json(
      await upload(study.id, [
        { externalId: "u1", data: { text: "a", part: "pre" } },
        { externalId: "u2", data: { text: "b", part: '["pre", "post"]' } },
        { externalId: "u3", data: { text: "c", part: '{"post": null}' } },
      ]),
    );
    const [u1, u2, u3] = units.map((u: { id: number }) => u.id);
    const from = (group: string, column: string) =>
      app.request(`/api/study/${study.id}/sets/${group}/from-column`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ column }),
      });
    const made = await from("part_set", "part");
    expect(made.status).toBe(200);
    expect(await json(made)).toEqual({
      name: "part_set",
      sets: [
        { name: "post", unitIds: [u2, u3], ordered: false },
        { name: "pre", unitIds: [u1, u2], ordered: false },
      ],
    });
    const fields = await json(await app.request(`/api/study/${study.id}/units/fields`, { headers: adminHeaders }));
    expect(fields).toEqual([{ name: "text", type: "text" }]);
    const unit = await json(await app.request(`/api/study/${study.id}/units/${u1}`, { headers: adminHeaders }));
    expect(unit.data).toEqual({ text: "a" });
    expect((await from("part_set", "part")).status).toBe(400);
  });

  it("refuses to make sets from a field the design uses, and makes no unit version for one it doesn't", async () => {
    const study = await createStudy();
    await upload(study.id, [
      { externalId: "u1", data: { text: "a", part: "pre", shown: "x" } },
      { externalId: "u2", data: { text: "b", part: "post", shown: "y" } },
    ]);
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      children: [
        { type: "layout", template: "{{$unit.text}}" },
        { type: "question", name: "q", variable: { type: "confirm", question: "?" } },
      ],
    };
    const version = await json(
      await app.request(`/api/study/${study.id}/design`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ items: [loop] }),
      }),
    );
    const deploy = () =>
      app.request(`/api/study/${study.id}/deployment`, {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ designVersionId: version.id, units: true }),
      });
    expect((await deploy()).status).toBe(200);
    const from = (column: string) =>
      app.request(`/api/study/${study.id}/sets/part_set/from-column`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ column }),
      });
    const used = await from("text");
    expect(used.status).toBe(409);
    expect((await json(used)).error).toMatch(/The design uses text: remove it from the design first/);

    const versions = () => query(db, "SELECT id FROM unit_versions WHERE study_id = $1 ORDER BY id", [study.id]);
    const before = await versions();
    expect((await from("part")).status).toBe(200);
    const pending = await json(
      await app.request(`/api/study/${study.id}/deployment/pending`, { headers: adminHeaders }),
    );
    expect(pending.units).toMatchObject({ added: 0, changed: 0, removed: 0, sets: true });
    expect((await deploy()).status).toBe(200);
    expect(await versions()).toEqual(before);
    const live = await json(await app.request(`/api/study/${study.id}/sets?live=true`, { headers: adminHeaders }));
    expect(live.map((g: { name: string }) => g.name)).toEqual(["part_set"]);
  });

  it("makes a coder set from a field of email addresses, naming the coders the study doesn't have", async () => {
    const team = await createStudy("Team", "team");
    await app.request(`/api/study/${team.id}/coders`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [{ email: "anna@uni.nl" }] }),
    });
    const units = await json(
      await upload(team.id, [
        { externalId: "u1", data: { who: "Anna@uni.nl" } },
        { externalId: "u2", data: { who: "carl@uni.nl" } },
      ]),
    );
    const from = () =>
      app.request(`/api/study/${team.id}/sets/coder_set/from-column`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ column: "who" }),
      });
    const refused = await from();
    expect(refused.status).toBe(400);
    expect(await json(refused)).toMatchObject({ code: "unknown_coders", coders: ["carl@uni.nl"] });
    const replaced = await upload(team.id, [{ externalId: "u2", data: { who: "anna@uni.nl" } }], true);
    expect(replaced.status).toBe(201);
    const res = await from();
    const made = await json(res);
    expect(res.status, JSON.stringify(made)).toBe(200);
    expect(made.sets).toEqual([
      { name: expect.any(String), unitIds: units.map((u: { id: number }) => u.id), ordered: false },
    ]);
    expect(made.sets[0].name).not.toContain("@");
  });

  it("gives only a crowd group sets", async () => {
    const team = await createStudy("Team", "team");
    const [unit] = await json(await upload(team.id, [{ externalId: "u1", data: { n: 1 } }]));
    const res = await app.request(`/api/study/${team.id}/sets/framing`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ sets: [{ name: "a", unitIds: [unit.id] }] }),
    });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/only a crowd has group sets/);
  });
});

describe("units: set columns in an upload", () => {
  const upload = (studyId: number, units: object[]) =>
    app.request(`/api/study/${studyId}/units`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units, overwrite: true }),
    });
  const sets = async (studyId: number) =>
    json(await app.request(`/api/study/${studyId}/sets`, { headers: adminHeaders }));

  it("writes each unit's cells into the draft's sets, not into its data, keeping the positions of every batch", async () => {
    const study = await createStudy();
    const first = await upload(study.id, [
      { externalId: "u1", data: { text: "a" }, sets: { part_set: { a: 3 }, test_set: { check: null } } },
      { externalId: "u2", data: { text: "b" }, sets: { part_set: { a: 1, b: null } } },
    ]);
    expect(first.status).toBe(201);
    const [u1, u2] = (await json(first)).map((u: { id: number; data: object }) => {
      expect(u.data).toEqual({ text: expect.any(String) });
      return u.id;
    });
    const second = await upload(study.id, [{ externalId: "u3", data: { text: "c" }, sets: { part_set: { a: 2 } } }]);
    const [u3] = (await json(second)).map((u: { id: number }) => u.id);
    expect(await sets(study.id)).toEqual([
      {
        name: "part_set",
        sets: [
          { name: "a", unitIds: [u2, u3, u1], ordered: true },
          { name: "b", unitIds: [u2], ordered: false },
        ],
      },
      { name: "test_set", sets: [{ name: "check", unitIds: [u1], ordered: false }] },
    ]);
    // An empty cell: in no set of that column; other columns and units stay
    await upload(study.id, [{ externalId: "u2", data: { text: "b" }, sets: { part_set: {} } }]);
    expect((await sets(study.id))[0].sets).toEqual([
      { name: "a", unitIds: [u3, u1], ordered: true },
      { name: "b", unitIds: [], ordered: false },
    ]);
    const fields = await json(await app.request(`/api/study/${study.id}/units/fields`, { headers: adminHeaders }));
    expect(fields).toEqual([{ name: "text", type: "text" }]);
  });

  it("gives a fresh study the same sets from the cells of a study's sets (units.csv's set columns)", async () => {
    const original = await createStudy("Original");
    const units = ["u1", "u2", "u3"].map((externalId) => ({ externalId, data: { text: externalId } }));
    const ids = (await json(await upload(original.id, units))).map((u: { id: number }) => u.id);
    const written = [
      { name: "a", unitIds: [ids[2], ids[0]], ordered: true },
      { name: "b", unitIds: [ids[0], ids[1]], ordered: false },
    ];
    await app.request(`/api/study/${original.id}/sets/part_set`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ sets: written }),
    });
    const cells = setCells((await sets(original.id))[0].sets);
    const copy = await createStudy("Copy");
    const copied = await json(
      await upload(
        copy.id,
        units.map((u, i) => ({ ...u, sets: { part_set: cells.get(ids[i]) ?? {} } })),
      ),
    );
    const byOriginal = new Map(ids.map((id: number, i: number) => [id, copied[i].id]));
    expect((await sets(copy.id))[0].sets).toEqual(
      written.map((set) => ({ ...set, unitIds: set.unitIds.map((id) => byOriginal.get(id)) })),
    );
  });

  it("takes only the set columns the study can have, with fitting sets; nothing is saved otherwise", async () => {
    const crowd = await createStudy();
    const refused = async (units: object[], status = 400) => {
      const res = await upload(crowd.id, units);
      expect(res.status).toBe(status);
      return (await json(res)).error as string;
    };
    const unit = (sets: object) => [{ externalId: "u1", data: { text: "a" }, sets }];
    expect(await refused(unit({ coder_set: { x: null } }))).toMatch(/can have part_set, test_set\./);
    expect(await refused(unit({ arm: { a: null } }))).toMatch(/added on the Coders page first/);
    expect(await refused(unit({ test_set: { bogus: null } }))).toMatch(/not a test set/);
    expect(await refused(unit({ test_set: { check: null, practice: null } }))).toMatch(/one test set at most/);
    expect(await refused(unit({ part_set: { "a;b": null } }))).toBeTruthy();
    expect(await json(await app.request(`/api/study/${crowd.id}/units`, { headers: adminHeaders }))).toMatchObject({
      units: [],
    });
    await upload(crowd.id, unit({ part_set: { a: 1 } }));
    const mixed = await refused([{ externalId: "u2", data: { text: "b" }, sets: { part_set: { a: null } } }]);
    expect(mixed).toMatch(/all or none/);
    // A group set the crowd has
    await app.request(`/api/study/${crowd.id}/sets/arm`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ sets: [{ name: "a", unitIds: [] }] }),
    });
    expect((await upload(crowd.id, unit({ arm: { a: null } }))).status).toBe(201);
  });

  it("names a team's coders by id or address, only while the researchers assign the units", async () => {
    const team = await createStudy("Team", "team");
    const added = await app.request(`/api/study/${team.id}/coders`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [{ email: "anna@uni.nl" }] }),
    });
    const [anna] = (await json(added)).coders;
    const unit = (who: string) => [{ externalId: "u1", data: { text: "a" }, sets: { coder_set: { [who]: null } } }];
    const unknown = await upload(team.id, unit("carl@uni.nl"));
    expect(unknown.status).toBe(400);
    expect(await json(unknown)).toMatchObject({ code: "unknown_coders", coders: ["carl@uni.nl"] });
    expect((await upload(team.id, unit("Anna@uni.nl"))).status).toBe(201);
    expect((await sets(team.id))[0].sets).toEqual([
      { name: anna.coder, unitIds: [expect.any(Number)], ordered: false },
    ]);
    await app.request(`/api/study/${team.id}/distribution`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ distribution: { mode: "divided", divide: { codersPerUnit: { min: 1 } } } }),
    });
    const divided = await upload(team.id, unit(anna.coder));
    expect(divided.status).toBe(409);
    expect(await json(divided)).toMatchObject({ code: "not_assigning" });
  });
});

/** The status a store call would answer with: 200, or its HttpError's. */
async function status(call: Promise<unknown>): Promise<number> {
  try {
    await call;
    return 200;
  } catch (err) {
    if (err instanceof HttpError) return err.status;
    throw err;
  }
}

/** Deploys a design with one loop (and the study's units); its design version's id. */
async function deployConfirmLoop(studyId: number): Promise<number> {
  const question = { type: "question", name: "q", variable: { type: "confirm", question: "?" } };
  const loop = { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }, question] };
  const version = await json(
    await app.request(`/api/study/${studyId}/design`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ items: [loop] }),
    }),
  );
  const deployed = await app.request(`/api/study/${studyId}/deployment`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ designVersionId: version.id, units: true }),
  });
  expect(deployed.status).toBe(200);
  return version.id as number;
}

describe("annotations: finished counts and resets", () => {
  const value = (code: string): VariableValue => ({ done: true, skip: false, values: [{ value: code }] });

  async function setup() {
    const study = await createStudy();
    const store = new DbStore(db, study.id);
    const units = (await json(
      await app.request(`/api/study/${study.id}/units`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          units: [
            { externalId: "u1", data: {} },
            { externalId: "u2", data: {} },
          ],
        }),
      }),
    )) as { id: number }[];
    // Deployed: answers name the design version and the unit version they were given under
    const designVersionId = await deployConfirmLoop(study.id);
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES ($1, 'x', 'annotations-link')", [study.id]);
    const { coder } = await store.resolveCoder({
      coderKey: "k",
      linkSecret: "annotations-link",
      sessionRules: PUBLIC_LINK_RULES,
    });
    const put = (unitId: number, variables: Record<string, VariableValue>) =>
      store.putAnnotation({ unitId, sessionId: coder.sessionId, variables, designVersionId });
    const finished = (variables: string[]) => store.listFinished({ loops: [{ loop: "l", variables }] });
    return { study, units, coder, put, finished };
  }

  it("counts a unit as finished only when every given variable is live", async () => {
    const { units, put, finished } = await setup();
    await put(units[0].id, { q1: value("a"), q2: value("b") });
    await put(units[1].id, { q1: value("a") });

    expect((await finished(["q1", "q2"])).map((f) => f.unitId)).toEqual([units[0].id]);
    expect((await finished(["q1"])).map((f) => f.unitId)).toEqual([units[0].id, units[1].id]);
    // a question added later: nothing is finished until it is answered
    expect(await finished(["q1", "q2", "q3"])).toEqual([]);
  });

  it("upserts per variable and keeps variables that weren't sent", async () => {
    const { units, put, finished } = await setup();
    await put(units[0].id, { old: value("x"), q1: value("a") });
    await put(units[0].id, { q1: value("b") });
    const rows = await query<{ variable: string; value: VariableValue }>(
      db,
      "SELECT variable, value FROM annotation_values WHERE retired_at IS NULL ORDER BY variable",
    );
    expect(rows.map((r) => [r.variable, r.value.values?.[0].value])).toEqual([
      ["old", "x"],
      ["q1", "b"],
    ]);
    expect(await finished(["q1"])).toHaveLength(1);
  });

  it("resets by retiring values: they stay, but no longer count", async () => {
    const { study, units, put, finished } = await setup();
    await app.request(`/api/study/${study.id}/deployment`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ designVersionId: 1 }),
    });
    await put(units[0].id, { q1: value("a") });
    await put(units[1].id, { q1: value("a") });

    const res = await app.request(`/api/study/${study.id}/annotations/reset`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ variables: ["q1"], unitIds: [units[0].id] }),
    });
    expect(await json(res)).toEqual({ retired: 1 });
    expect(await query(db, "SELECT event, details FROM security_log WHERE event = 'answers_reset'")).toEqual([
      { event: "answers_reset", details: { studyId: study.id, retired: 1 } },
    ]);
    expect((await finished(["q1"])).map((f) => f.unitId)).toEqual([units[1].id]);
    // recoded after the reset: a new live row next to the retired one
    await put(units[0].id, { q1: value("b") });
    expect(
      await query(db, "SELECT COUNT(*)::int AS n FROM annotation_values WHERE unit_id = $1", [units[0].id]),
    ).toEqual([{ n: 2 }]);
    expect(await finished(["q1"])).toHaveLength(2);
  });
});

describe("links, coder progress and overview", () => {
  const value = (code: string): VariableValue => ({ done: true, skip: false, values: [{ value: code }] });

  async function setup() {
    const study = await createStudy("Test study");
    const store = new DbStore(db, study.id);
    const units = (await json(
      await app.request(`/api/study/${study.id}/units`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          units: [
            { externalId: "u1", data: {} },
            { externalId: "u2", data: {} },
          ],
        }),
      }),
    )) as { id: number }[];
    const question = (name: string) => ({ type: "question", name, variable: { type: "confirm", question: "?" } });
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      label: "l",
      units: {},
      children: [{ type: "layout", template: "" }, question("q1"), question("q2")],
    };
    let designVersionId = 0;
    const publish = async (items: object[]) => {
      const codebook = await json(
        await app.request(`/api/study/${study.id}/design`, {
          method: "POST",
          headers: adminHeaders,
          body: JSON.stringify(splitDesignItems(items)),
        }),
      );
      designVersionId = codebook.id;
      return app.request(`/api/study/${study.id}/deployment`, {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ designVersionId: codebook.id, units: true }),
      });
    };
    expect((await publish([loop])).status).toBe(200);
    const resolve = async (coderKey: string, linkSecret: string) =>
      (await store.resolveCoder({ coderKey, linkSecret, sessionRules: PUBLIC_LINK_RULES })).coder;
    const put = (sessionId: number, unitId: number, variables: Record<string, VariableValue>) =>
      store.putAnnotation({ unitId, sessionId, variables, designVersionId });
    const get = async (path: string) =>
      json(await app.request(`/api/study/${study.id}${path}`, { headers: adminHeaders }));
    return { study, units, loop, publish, resolve, put, get };
  }
  it("one link per study, kept by every deploy; revoked, renewed or reopened, never deleted", async () => {
    const { study, loop, publish, resolve, get } = await setup();
    const { links } = await get("/links");
    expect(links).toHaveLength(1);
    const [link] = links as { id: number; secret: string }[];
    expect(await status(resolve("a", link.secret))).toBe(200);
    expect((await get("/links")).links[0].uses).toBe(1);

    // A new secret: the old one stops working
    const renewed = await json(
      await app.request(`/api/study/${study.id}/links/${link.id}/secret`, { method: "POST", headers: adminHeaders }),
    );
    expect(renewed.secret).not.toBe(link.secret);
    expect(await status(resolve("b", link.secret))).toBe(404); // link_not_found

    const revoked = await json(
      await app.request(`/api/study/${study.id}/links/${link.id}/revoke`, { method: "POST", headers: adminHeaders }),
    );
    expect(revoked.revokedAt).not.toBeNull();
    expect(await status(resolve("c", renewed.secret))).toBe(403); // link_revoked
    // coders who already started keep their access
    expect(await status(resolve("a", link.secret))).toBe(200);
    // Reopened: new coders again
    const reopened = await json(
      await app.request(`/api/study/${study.id}/links/${link.id}/reopen`, { method: "POST", headers: adminHeaders }),
    );
    expect(reopened.revokedAt).toBeNull();
    expect(await status(resolve("c2", renewed.secret))).toBe(200);

    // Deploying again keeps the link
    expect((await publish([loop])).status).toBe(200);
    expect((await get("/links")).links.map((l: { id: number }) => l.id)).toEqual([link.id]);
  });

  it("reports coder progress and the overview from live answers", async () => {
    const { units, resolve, put, get } = await setup();
    const [link] = (await get("/links")).links;
    const coderA = await resolve("a", link.secret);
    await resolve("b", link.secret);
    await put(coderA.sessionId, units[0].id, { q1: value("x"), q2: value("y") });
    await put(coderA.sessionId, units[1].id, { q1: value("x") });

    // Newest first
    const { sessions: coders } = await get("/sessions");
    expect(coders[1]).toMatchObject({
      linkLabel: "Open link",
      answers: 3,
      finished: [{ loop: "loop_1", title: "l", units: 1 }],
    });
    expect(coders[1].lastActive).not.toBeNull();
    expect(coders[0]).toMatchObject({
      answers: 0,
      lastActive: null,
      finished: [{ loop: "loop_1", title: "l", units: 0 }],
    });

    const overview = await get("/overview");
    expect(overview).toMatchObject({
      units: 2,
      coders: { total: 2, started: 1, activeLastDay: 1 },
      answers: 3,
      codings: 1,
      loops: [{ loop: "loop_1", title: "l", codings: 1 }],
    });
    expect(overview.activity).toHaveLength(30);
    expect(overview.activity.at(-1)).toEqual({ day: new Date().toISOString().slice(0, 10), answers: 3, coders: 1 });
  });
});

describe("health checks", () => {
  it("/api/health says the process is up without asking the database; /api/ready asks it", async () => {
    const down = { execute: () => Promise.reject(new Error("connection refused")) } as unknown as Db;
    const health = await createApp(down).request("/api/health");
    expect(health.status).toBe(200);
    expect(await json(health)).toMatchObject({ ok: true, service: "annotinder" });

    const ready = await app.request("/api/ready");
    expect(ready.status).toBe(200);
    expect(await json(ready)).toEqual({ ok: true, service: "annotinder", database: true });
    const notReady = await createApp(down).request("/api/ready");
    expect(notReady.status).toBe(503);
    expect(await json(notReady)).toEqual({ ok: false, service: "annotinder", database: false });
  });

  it("a database that doesn't answer in time is not ready", async () => {
    const { databaseAnswers } = await import("../db/index.js");
    const hangs = { execute: () => new Promise(() => undefined) } as unknown as Db;
    expect(await databaseAnswers(hangs, 20)).toBe(false);
    expect(await databaseAnswers(db)).toBe(true);
  });
});

describe("the server's information page", () => {
  it("/api/info gives what the operator set and the version, without authentication", async () => {
    const info = {
      operator: "The Example Lab",
      hosting: "A university data centre in Exampletown",
      contact: "annotinder@example.org",
      privacyUrl: "https://example.org/privacy",
      termsUrl: null,
      sourceUrl: "https://example.org/our-annotinder",
    };
    const res = await createApp(db, { info }).request("/api/info");
    expect(res.status).toBe(200);
    expect(ServerInfoSchema.parse(await json(res))).toEqual({ ...info, version: CLIENT_VERSION });
  });

  it("says null for what is not set", async () => {
    expect(await json(await app.request("/api/info"))).toEqual({
      operator: null,
      hosting: null,
      contact: null,
      privacyUrl: null,
      termsUrl: null,
      sourceUrl: SOURCE_URL,
      version: CLIENT_VERSION,
    });
  });
});

describe("security headers", () => {
  it("sends nosniff, a referrer policy and no framing by others; a CSP on pages; HSTS over HTTPS", async () => {
    const res = await app.request("/api/health");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("strict-transport-security")).toBeNull();
    expect(res.headers.get("content-security-policy")).toBeNull(); // JSON: no policy needed

    const { contentSecurityPolicy } = await import("../shared/securityHeaders.js");
    const csp = contentSecurityPolicy({ frameAncestors: ["https://amcat.example"] });
    expect(csp).toContain("frame-ancestors 'self' https://amcat.example");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' 'sha256-");

    // The client's pages get the policy
    const { mkdirSync, mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "client-"));
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>x</title>");
    const page = await createApp(db, { clientDir: dir }).request("/some/page");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(page.headers.get("x-frame-options")).toBe("SAMEORIGIN");

    // Built files are cached for good; one that isn't there is not the app's page under a script's name
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "index-abc.js"), "1");
    const client = createApp(db, { clientDir: dir });
    const asset = await client.request("/assets/index-abc.js");
    expect(asset.status).toBe(200);
    expect(asset.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const missing = await client.request("/assets/index-old.js");
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBeNull();

    const secure = createApp(db, { https: true });
    expect((await secure.request("/api/health")).headers.get("strict-transport-security")).toBe("max-age=31536000");
  });
});

describe("request body limits", () => {
  const send = (path: string, method: string, bytes: number) =>
    app.request(path, { method, headers: adminHeaders, body: JSON.stringify({ padding: "x".repeat(bytes) }) });
  const KB = 1024;
  const MB = 1024 * KB;

  it("only the routes that take a study's units accept large bodies; 413 request_too_large otherwise", async () => {
    const study = await createStudy();
    const tooLarge = async (res: Response) => {
      expect(res.status).toBe(413);
      expect(await json(res)).toMatchObject({ code: "request_too_large" });
    };
    await tooLarge(await send(`/api/study/${study.id}/design`, "POST", 5 * MB));
    await tooLarge(await send(`/api/study/${study.id}/sets/train`, "PUT", 5 * MB));
    await tooLarge(await send("/api/coder/settings", "PUT", 100 * KB));
    await tooLarge(await send("/api/me/researcher-request", "POST", 100 * KB));
    await tooLarge(await send("/api/auth/logout", "POST", 100 * KB));
    await tooLarge(await send("/api/d/demostudy001/variables/unit", "POST", 3 * MB));
    // Units, an imported study and a study from a recipe: read, and refused for what they say
    for (const path of [`/api/study/${study.id}/units`, "/api/study/import", "/api/study/from-recipe"])
      expect((await send(path, "POST", 5 * MB)).status).toBe(400);
    // Within the limit: a design that isn't one
    expect((await send(`/api/study/${study.id}/design`, "POST", 3 * MB)).status).toBe(400);
  });
});
