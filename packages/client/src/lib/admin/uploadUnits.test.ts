import { describe, expect, it } from "vitest";
import type { SetGroupResponse, SetGroupWrite, UnitCreate } from "@annotinder/contracts";
import {
  UPLOAD_BATCH,
  csvUpload,
  idColumnOf,
  randomUnitIds,
  setLikeFields,
  uploadFailureText,
  uploadUnits,
  type UnitsUpload,
  type UploadApi,
} from "./uploadUnits";

const unit = (i: number): UnitCreate => ({ externalId: `u${i}`, data: { text: `text ${i}` } });
const units = (n: number) => Array.from({ length: n }, (_, i) => unit(i + 1));

function plan(over: Partial<UnitsUpload>): UnitsUpload {
  return {
    units: [],
    overwrite: false,
    overwriteCoded: false,
    join: [],
    addedIds: [],
    seed: 1,
    ...over,
  };
}

/** A server that keeps what it gets; `failAt`: the batch (from 1) that fails. */
function server(failAt?: number) {
  const stored: UnitCreate[] = [];
  const groups: Record<string, SetGroupWrite> = {};
  let batches = 0;
  const api: UploadApi = {
    createUnits: async (body) => {
      batches++;
      if (batches === failAt) throw new Error("the server is down");
      stored.push(...body.units);
    },
    listUnits: async () => stored.map((u, i) => ({ id: i + 1, externalId: u.externalId })),
    putSetGroup: async (group, body) => {
      groups[group] = body;
    },
  };
  return { api, stored, groups };
}

describe("uploading units", () => {
  it("uploads in batches and reports progress", async () => {
    const { api, stored } = server();
    const progress: number[] = [];
    const outcome = await uploadUnits(plan({ units: units(450) }), api, (n) => progress.push(n));
    expect(outcome).toEqual({ uploaded: 450, error: null });
    expect(stored).toHaveLength(450);
    expect(progress).toEqual([0, UPLOAD_BATCH, 2 * UPLOAD_BATCH]);
  });

  it("a failing third batch: stops, says why and how many were uploaded", async () => {
    const { api, stored } = server(3);
    const outcome = await uploadUnits(plan({ units: units(1000) }), api, () => {});
    expect(outcome).toEqual({ uploaded: 400, error: "the server is down" });
    expect(stored).toHaveLength(400);
    expect(uploadFailureText(outcome, 1000)).toBe("Uploaded 400 of 1000 units, then it stopped: the server is down");
  });

  it("sets that can't be saved: the units stay uploaded, and it says so", async () => {
    const { api } = server();
    const failing: UploadApi = { ...api, putSetGroup: () => Promise.reject(new Error("no such column")) };
    const group: SetGroupResponse = { name: "part_set", sets: [{ name: "pre", unitIds: [], ordered: false }] };
    const upload = plan({ units: units(2), join: [{ group, mode: "distribute" }], addedIds: ["u1"] });
    const outcome = await uploadUnits(upload, failing, () => {});
    expect(outcome).toEqual({ uploaded: 2, error: "no such column" });
    expect(uploadFailureText(outcome, 2)).toBe(
      "The 2 units were uploaded, but their sets were not saved: no such column",
    );
  });

  it("new units join the chosen set columns", async () => {
    const { api, groups } = server();
    const group: SetGroupResponse = { name: "coder_set", sets: [{ name: "anna", unitIds: [], ordered: false }] };
    await uploadUnits(
      plan({ units: units(2), join: [{ group, mode: "distribute" }], addedIds: ["u1", "u2"] }),
      api,
      () => {},
    );
    expect([...groups.coder_set.sets[0].unitIds].sort()).toEqual([1, 2]);
  });
});

describe("what a CSV makes", () => {
  const csv = {
    name: "units.csv",
    headers: ["text", "ID", "coder_set"],
    rows: [
      ["a", "u1", "anna"],
      ["b", "u2", '["anna", "bob"]'],
    ],
    hints: [],
  };
  const mapping = [
    { column: 0, field: "text", type: "text" as const },
    { column: 2, field: "coder_set", type: "text" as const },
  ];

  it("finds the id column by its name", () => {
    expect(idColumnOf(csv.headers)).toBe(1);
    expect(idColumnOf(["text", "source"])).toBe(-1);
  });

  it("uploads every column as data, also one named like a set", () => {
    const upload = csvUpload(csv, 1, mapping, []);
    expect(upload.errors).toEqual([]);
    expect(upload.units).toEqual([
      { externalId: "u1", data: { text: "a", coder_set: "anna" } },
      { externalId: "u2", data: { text: "b", coder_set: '["anna", "bob"]' } },
    ]);
    expect(upload.uploaded).toEqual(["text", "coder_set"]);
  });

  it("is blocked without an id column", () => {
    expect(csvUpload(csv, -1, mapping, []).errors).toEqual(["Choose the column with each unit's id"]);
  });

  it("names the fields to make sets from: named like a role or one of the study's set columns", () => {
    expect(setLikeFields(["text", "coder_set", "framing", "topic"], ["framing"])).toEqual(["coder_set", "framing"]);
  });
});

describe("randomUnitIds", () => {
  it("makes unique ids of 12 letters and digits, none of them taken", () => {
    const ids = randomUnitIds(500, new Set(["taken"]));
    expect(new Set(ids).size).toBe(500);
    expect(ids.every((id) => /^[a-z0-9]{12}$/.test(id))).toBe(true);
  });
});
