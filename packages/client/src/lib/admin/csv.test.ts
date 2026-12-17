import { describe, it, expect } from "vitest";
import { setCells, type AnnotationRow } from "@annotinder/contracts";
import { assignAllColumns, columnTypes, csvToUnits, initialMapping, parseCsv } from "./csv";
import { toCsv, unitsTable } from "./exportData";

describe("parseCsv", () => {
  it("parses a simple CSV", () => {
    const { headers, rows } = parseCsv("id,text\n1,hello\n2,world\n");
    expect(headers).toEqual(["id", "text"]);
    expect(rows).toEqual([
      ["1", "hello"],
      ["2", "world"],
    ]);
  });

  it("handles quoted fields with embedded commas and quotes", () => {
    const { headers, rows } = parseCsv('id,text\n1,"hello, world"\n2,"she said ""hi"""\n');
    expect(headers).toEqual(["id", "text"]);
    expect(rows).toEqual([
      ["1", "hello, world"],
      ["2", 'she said "hi"'],
    ]);
  });

  it("reads Windows line ends, and a newline in a quoted cell", () => {
    const { headers, rows, hints } = parseCsv('id,text\r\n1,"two\nlines"\r\n2,b\r\n');
    expect(headers).toEqual(["id", "text"]);
    expect(rows).toEqual([
      ["1", "two\nlines"],
      ["2", "b"],
    ]);
    expect(hints).toEqual([]);
  });

  it("leaves out a byte order mark", () => {
    expect(parseCsv("\uFEFFid,text\n1,a\n").headers).toEqual(["id", "text"]);
  });

  it("reads a file separated by semicolons, and says so", () => {
    const { headers, rows, separator, hints } = parseCsv('id;text;coder_set\n1;"a; b";anna\n2;c,d;bob\n');
    expect(separator).toBe(";");
    expect(headers).toEqual(["id", "text", "coder_set"]);
    expect(rows).toEqual([
      ["1", "a; b", "anna"],
      ["2", "c,d", "bob"],
    ]);
    expect(hints).toEqual(["Read as separated by semicolons (;): the first line has no commas."]);
  });

  it("keeps semicolons in the cells of a comma file (anna;bob)", () => {
    const { separator, rows } = parseCsv("id,coder_set\n1,anna;bob\n");
    expect(separator).toBe(",");
    expect(rows).toEqual([["1", "anna;bob"]]);
  });

  it("says where a quote is never closed", () => {
    const { rows, hints } = parseCsv('id,text\n1,a\n2,"b\n3,c\n');
    expect(rows).toEqual([
      ["1", "a"],
      ["2", "b\n3,c\n"],
    ]);
    expect(hints).toHaveLength(1);
    expect(hints[0]).toContain("line 3 is never closed");
  });

  it("reads a quote inside a cell as a character", () => {
    const { rows, hints } = parseCsv('id,text\n1,5" screen\n2,"quoted" then more\n');
    expect(rows).toEqual([
      ["1", '5" screen'],
      ["2", "quoted then more"],
    ]);
    expect(hints).toEqual([]);
  });

  it("says how many rows have more or fewer cells than the header", () => {
    const { rows, hints } = parseCsv("id,text\n1\n2,b,extra\n3,c\n");
    expect(rows).toEqual([["1"], ["2", "b", "extra"], ["3", "c"]]);
    expect(hints).toEqual([
      "2 rows have more or fewer cells than the first line (2): missing cells are empty, extra cells are left out.",
    ]);
    // A short row's missing cell is empty, an extra cell is not uploaded
    const units = csvToUnits(["id", "text"], rows, 0, [{ column: 1, field: "text", type: "text" }]).units;
    expect(units.map((u) => u.data.text)).toEqual(["", "b", "c"]);
  });

  it("handles a file with no trailing newline", () => {
    const { rows } = parseCsv("id,text\n1,a\n2,b");
    expect(rows).toEqual([
      ["1", "a"],
      ["2", "b"],
    ]);
  });
});

describe("csvToUnits", () => {
  const headers = ["id", "Text", "count", "ok", "notes"];
  const rows = [
    ["1", "hello", "42", "true", "x"],
    ["2", "world", "", "false", "y"],
  ];

  it("uploads the columns given a name, with their (inferred) types", () => {
    const mapping = assignAllColumns(headers, rows, initialMapping(headers, rows, []), [], 0);
    expect(mapping.map((m) => [m.field, m.type])).toEqual([
      ["", "number"],
      ["text", "text"],
      ["count", "number"],
      ["ok", "boolean"],
      ["notes", "text"],
    ]);
    // Skip the notes column.
    const chosen = mapping.map((m) => (m.column === 4 ? { ...m, field: "" } : m));
    const result = csvToUnits(headers, rows, 0, chosen);
    expect(result.fields).toEqual([
      { name: "text", type: "text" },
      { name: "count", type: "number" },
      { name: "ok", type: "boolean" },
    ]);
    expect(result.units).toEqual([
      { externalId: "1", data: { text: "hello", count: 42, ok: true } },
      { externalId: "2", data: { text: "world", count: null, ok: false } },
    ]);
    expect(result.errors).toEqual([]);
  });

  it("types a column of links to audio or video files as such, and says which values aren't links", () => {
    const h = ["id", "clip", "page"];
    const r = [
      ["1", "https://x.org/a.mp3", "https://x.org/1"],
      ["2", " https://x.org/b.ogg", "https://x.org/2"],
    ];
    const mapping = assignAllColumns(h, r, initialMapping(h, r, []), [], 0);
    expect(mapping.map((m) => m.type)).toEqual(["number", "audio", "text"]);
    expect(csvToUnits(h, r, 0, mapping).units[1].data).toEqual({
      clip: "https://x.org/b.ogg",
      page: "https://x.org/2",
    });
    // Chosen as video: every value must be an https link
    const asVideo = mapping.map((m) => (m.column === 2 ? { ...m, type: "video" as const } : m));
    expect(csvToUnits(h, r, 0, asVideo).errors).toEqual([]);
    const bad = [...r, ["3", "x.mp3", "http://x.org/3"]];
    expect(csvToUnits(h, bad, 0, asVideo).errors).toEqual([
      "clip: 1 value isn't an https:// link ('x.mp3')",
      "page: 1 value isn't an https:// link ('http://x.org/3')",
    ]);
  });

  it("links columns to the study's fields, leaves unmapped fields empty, and reports what doesn't fit", () => {
    const studyFields = [
      { name: "text", type: "text" as const },
      { name: "count", type: "number" as const },
      { name: "source", type: "text" as const },
    ];
    const mapping = initialMapping(headers, rows, studyFields);
    expect(mapping.map((m) => m.field)).toEqual(["", "text", "count", "", ""]);
    const result = csvToUnits(headers, rows, 0, mapping, studyFields);
    expect(result.units[0].data).toEqual({ text: "hello", count: 42, source: null });

    const bad = csvToUnits(
      ["id", "count"],
      [
        ["1", "many"],
        ["2", "n/a"],
      ],
      0,
      [{ column: 1, field: "count", type: "text" }],
      studyFields,
    );
    expect(bad.errors).toEqual(["count: 2 values aren't numbers ('many', 'n/a')"]);
    const names = csvToUnits(headers, rows, 0, [
      { column: 1, field: "a b", type: "text" },
      { column: 4, field: "x", type: "text" },
      { column: 3, field: "x", type: "text" },
    ]);
    expect(names.errors).toEqual([
      "Text: Field name: only letters, digits and _, not starting with a digit",
      "notes: Two columns are uploaded as x",
      "ok: Two columns are uploaded as x",
    ]);
  });

  it("two columns with the same header: one field needs two names", () => {
    const twice = ["id", "text", "text"];
    const cells = [["1", "a", "b"]];
    const studyFields = [{ name: "text", type: "text" as const }];
    const linked = initialMapping(twice, cells, studyFields);
    expect(csvToUnits(twice, cells, 0, linked, studyFields).errors).toEqual([
      "text: Two columns are uploaded as text",
      "text: Two columns are uploaded as text",
    ]);
    // "Use column names" gives the second its own name
    const named = assignAllColumns(twice, cells, initialMapping(twice, cells, []), [], 0);
    expect(named.map((m) => m.field)).toEqual(["", "text", "text_2"]);
  });

  it("checks the ids", () => {
    const result = csvToUnits(
      ["id", "t"],
      [
        ["1", "a"],
        ["1", "b"],
        ["", "c"],
      ],
      0,
      [{ column: 1, field: "t", type: "text" }],
    );
    expect(result.errors).toEqual(["Some rows have no id", "The id '1' occurs more than once in id"]);
  });
});

describe("set columns", () => {
  const headers = ["id", "text", "part_set", "arm"];
  const rows = [
    ["1", "a", '{"pre": 2}', '{"x": null}'],
    ["2", "b", '{"pre": 1, "post": null}', ""],
    ["3", "c", "", "{}"],
  ];

  it("takes a column of JSON objects as a set column: not data, each unit's cell in `sets`", () => {
    const mapping = initialMapping(headers, rows, []);
    expect(mapping.map((m) => [m.field, m.type])).toEqual([
      ["", "number"],
      ["", "text"],
      ["part_set", "set"],
      ["arm", "set"],
    ]);
    const chosen = assignAllColumns(headers, rows, mapping, [], 0);
    const result = csvToUnits(headers, rows, 0, chosen, [], ["part_set", "test_set", "arm"]);
    expect(result.errors).toEqual([]);
    expect(result.fields).toEqual([{ name: "text", type: "text" }]);
    expect(result.setColumns).toEqual(["part_set", "arm"]);
    expect(result.units).toEqual([
      { externalId: "1", data: { text: "a" }, sets: { part_set: { pre: 2 }, arm: { x: null } } },
      { externalId: "2", data: { text: "b" }, sets: { part_set: { pre: 1, post: null }, arm: {} } },
      { externalId: "3", data: { text: "c" }, sets: { part_set: {}, arm: {} } },
    ]);
  });

  it("refuses a set column the study can't have, and objects that aren't set cells", () => {
    const mapping = initialMapping(headers, rows, []);
    expect(csvToUnits(headers, rows, 0, mapping, [], ["part_set", "test_set"]).errors).toEqual([
      "arm: Not a set column of this study (part_set, test_set)",
    ]);
    const bad = [["1", "a", '{"pre": 0}', "{}"]];
    expect(csvToUnits(headers, bad, 0, mapping, [], ["part_set", "arm"]).errors).toEqual([
      `part_set: 1 value isn't a set cell ({"name": position or null}) ('{"pre": 0}')`,
    ]);
  });

  it("reads back units.csv's set columns as the same sets", () => {
    const groups = [
      { name: "part_set", sets: [{ name: "pre", unitIds: [3, 1], ordered: true }] },
      {
        name: "coder_set",
        sets: [
          { name: "k7m2q9xt", unitIds: [1, 2], ordered: false },
          { name: "p3x8", unitIds: [2], ordered: false },
        ],
      },
    ];
    const versions = [1, 2, 3].map((unitId) => ({
      id: unitId + 10,
      unitId,
      externalId: `u${unitId}`,
      hash: "h",
      created: new Date(0),
      removed: false,
      data: { text: `t${unitId}` },
    }));
    const answers = versions.map((v) => ({ unitVersionId: v.id }) as AnnotationRow);
    const csv = parseCsv(toCsv(unitsTable(versions, answers, [], groups)));
    const idColumn = csv.headers.indexOf("unit_id");
    const mapping = initialMapping(csv.headers, csv.rows, []);
    const result = csvToUnits(csv.headers, csv.rows, idColumn, mapping, [], ["coder_set", "part_set"]);
    expect(result.errors).toEqual([]);
    for (const { name, sets } of groups) {
      const cells = setCells(sets);
      for (const unit of result.units)
        expect(unit.sets?.[name]).toEqual(cells.get(Number(unit.externalId.slice(1))) ?? {});
    }
  });
});

describe("columnTypes", () => {
  it("types columns by their values, whatever their names", () => {
    expect(
      columnTypes(
        ["n", "answer_n", "feedback_n"],
        [
          ["1", "2..3", "a"],
          ["4", "5", "b"],
        ],
      ),
    ).toEqual(["number", "text", "text"]);
  });
});
