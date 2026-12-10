import { describe, expect, it } from "vitest";
import type { CoderResponse, SetGroupResponse, SetGroupWrite, UnitCreate } from "@annotinder/contracts";
import { coderNames } from "./coderNames";
import {
  UPLOAD_BATCH,
  csvUpload,
  detectColumns,
  randomUnitIds,
  unitsLosingRole,
  unknownCodersText,
  unknownFileCoders,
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
    setGroups: [],
    join: [],
    addedIds: [],
    seed: 1,
    coderIdOf: (value) => value,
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

  it("the file's role columns replace the column, by the units' ids", async () => {
    const { api, groups } = server();
    const cells = [
      { externalId: "u1", cell: "anna" },
      { externalId: "u2", cell: "anna;bob" },
    ];
    const outcome = await uploadUnits(
      plan({ units: units(2), setGroups: [{ group: "coder_set", cells }] }),
      api,
      () => {},
    );
    expect(outcome.error).toBeNull();
    expect(groups.coder_set.sets.map((s) => [s.name, s.unitIds])).toEqual([
      ["anna", [1, 2]],
      ["bob", [2]],
    ]);
  });

  it("translates a coder_set's values to coder ids before making sets: one coder, however written, is one set", async () => {
    const { api, groups } = server();
    const ids: Record<string, string> = { k7m2q9xt: "k7m2q9xt", "anna@uni.nl": "k7m2q9xt", "bob@uni.nl": "b0b0b0b0" };
    const cells = [
      { externalId: "u1", cell: "Anna@uni.nl" },
      { externalId: "u2", cell: "anna@uni.nl;bob@uni.nl" },
      { externalId: "u3", cell: "k7m2q9xt;ANNA@uni.nl" },
    ];
    const outcome = await uploadUnits(
      plan({
        units: units(3),
        setGroups: [{ group: "coder_set", cells }],
        coderIdOf: (value) => ids[value.toLowerCase()],
      }),
      api,
      () => {},
    );
    expect(outcome.error).toBeNull();
    expect(groups.coder_set.sets.map((s) => [s.name, s.unitIds])).toEqual([
      ["k7m2q9xt", [1, 2, 3]],
      ["b0b0b0b0", [2]],
    ]);
  });

  it("sets that can't be saved: the units stay uploaded, and it says so", async () => {
    const { api } = server();
    const failing: UploadApi = { ...api, putSetGroup: () => Promise.reject(new Error("no such column")) };
    const upload = plan({
      units: units(2),
      setGroups: [{ group: "coder_set", cells: [{ externalId: "u1", cell: "a" }] }],
    });
    const outcome = await uploadUnits(upload, failing, () => {});
    expect(outcome).toEqual({ uploaded: 2, error: "no such column" });
    expect(uploadFailureText(outcome, 2)).toBe(
      "The 2 units were uploaded, but their sets were not saved: no such column",
    );
  });

  it("new units join the chosen role columns", async () => {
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

describe("units that lose their role column", () => {
  const studyUnits = [1, 2, 3, 4].map((id) => ({ id, externalId: `u${id}` }));
  const studyGroups: SetGroupResponse[] = [
    {
      name: "coder_set",
      sets: [
        { name: "anna", unitIds: [1, 2, 3], ordered: false },
        { name: "bob", unitIds: [3, 4], ordered: false },
      ],
    },
  ];

  it("counts the column's units that are not in the file", () => {
    const file = [{ group: "coder_set" as const, cells: [{ externalId: "u1", cell: "anna" }] }];
    expect(unitsLosingRole(file, studyGroups, studyUnits)).toEqual([{ group: "coder_set", count: 3 }]);
  });

  it("is empty when every unit of the column is in the file, or the column is new", () => {
    const cells = studyUnits.map((u) => ({ externalId: u.externalId, cell: "anna" }));
    expect(unitsLosingRole([{ group: "coder_set", cells }], studyGroups, studyUnits)).toEqual([]);
    expect(unitsLosingRole([{ group: "part_set", cells: [] }], studyGroups, studyUnits)).toEqual([]);
  });
});

describe("what a CSV makes", () => {
  const csv = {
    name: "units.csv",
    headers: ["text", "ID", "coder_set", "test_set"],
    rows: [
      ["a", "u1", "anna", "gold"],
      ["b", "u2", "anna;bob", ""],
    ],
    hints: [],
  };
  const mapping = [{ column: 0, field: "text", type: "text" as const }];

  it("finds the id column and the role columns by their names", () => {
    expect(detectColumns(csv.headers)).toEqual({ idColumn: 1, roles: { 2: "coder_set", 3: "test_set" } });
    expect(detectColumns(["text", "source"])).toEqual({ idColumn: -1, roles: {} });
  });

  it("the units, and the role columns' cells by unit id", () => {
    const upload = csvUpload(csv, 1, mapping, { 2: "coder_set" }, []);
    expect(upload.errors).toEqual([]);
    expect(upload.units.map((u) => u.externalId)).toEqual(["u1", "u2"]);
    expect(upload.setGroups).toEqual([
      {
        group: "coder_set",
        cells: [
          { externalId: "u1", cell: "anna" },
          { externalId: "u2", cell: "anna;bob" },
        ],
      },
    ]);
  });

  it("says what blocks the upload: no id column, a role twice, a test set that isn't one", () => {
    expect(csvUpload(csv, -1, mapping, {}, []).errors).toEqual([
      "Choose the column with each unit's id: set its type to Unit id",
    ]);
    expect(csvUpload(csv, 1, mapping, { 2: "coder_set", 3: "coder_set" }, []).errors).toEqual([
      "Two columns are uploaded as coder_set",
    ]);
    const errors = csvUpload(csv, 1, mapping, { 2: "test_set" }, []).errors;
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^Column coder_set: /);
  });
});

describe("a file's coder_set column", () => {
  const cells = (...values: string[]) => [
    { group: "coder_set" as const, cells: values.map((cell, i) => ({ externalId: `u${i}`, cell })) },
  ];

  const coder = (c: string, name: string, email: string | null = null) =>
    ({ coder: c, name, email, participantId: null, pseudonym: `p ${c}`, kind: "expert" }) as CoderResponse;
  const experts = coderNames([coder("k7m2q9xt", "Anna", "anna@uni.nl"), coder("x3x3x3x3", "carl", "carl@uni.nl")]);

  it("names expert coders by email address (ignoring case) or id: the others are found, each once", () => {
    // Bob@ and bob@ are one coder to add; a name names nobody
    expect(
      unknownFileCoders(
        cells("ANNA@uni.nl;bob@uni.nl", "carl@uni.nl#2;x3x3x3x3", "Bob@uni.nl;", "", "Anna"),
        experts.idOf,
      ),
    ).toEqual(["bob@uni.nl", "Anna"]);
    expect(unknownFileCoders(cells("k7m2q9xt", "anna@uni.nl;carl@uni.nl"), experts.idOf)).toEqual([]);
  });

  it("other role columns name no coders; a cell that can't be read has its own error", () => {
    const parts = [{ group: "part_set" as const, cells: [{ externalId: "u1", cell: "pre" }] }];
    const none = () => undefined;
    expect(unknownFileCoders(parts, none)).toEqual([]);
    expect(unknownFileCoders(cells("anna#x"), none)).toEqual([]);
  });

  it("is uploaded by the coders' ids", async () => {
    const { api, groups } = server();
    const setGroups = [
      { group: "coder_set" as const, cells: [{ externalId: "u1", cell: "anna@uni.nl;Carl@uni.nl" }] },
      { group: "part_set" as const, cells: [{ externalId: "u1", cell: "anna" }] },
    ];
    const upload = plan({ units: units(1), setGroups, coderIdOf: experts.idOf });
    expect((await uploadUnits(upload, api, () => {})).error).toBeNull();
    expect(groups.coder_set!.sets.map((s) => s.name).sort()).toEqual(["k7m2q9xt", "x3x3x3x3"]);
    expect(groups.part_set!.sets.map((s) => s.name)).toEqual(["anna"]);
  });

  it("says who to add first", () => {
    expect(unknownCodersText(["bob@uni.nl"])).toBe(
      "The coder_set column has an email address without a coder in this study: bob@uni.nl. Add this coder first, or take it out of the file.",
    );
    expect(unknownCodersText(["bob@uni.nl", "dora@uni.nl"])).toContain(
      "email addresses without a coder in this study: bob@uni.nl, dora@uni.nl. Add these coders first",
    );
  });
});

describe("randomUnitIds", () => {
  it("makes unique ids of 12 letters and digits, none of them taken", () => {
    const ids = randomUnitIds(500, new Set(["taken"]));
    expect(new Set(ids).size).toBe(500);
    expect(ids.every((id) => /^[a-z0-9]{12}$/.test(id))).toBe(true);
  });
});
