import { describe, expect, it } from "vitest";
import {
  UnitsSpecSchema,
  addedFields,
  checkUnitData,
  isAnswerColumn,
  fieldsOfUnits,
  inferFieldType,
  parseFieldValue,
  toUnitFieldName,
  fieldNameProblem,
  valueMisfit,
} from "./unitFields.js";

describe("unit fields", () => {
  it("infers a CSV column's type from its non-empty values", () => {
    expect(inferFieldType(["42", " -1.5", "", "0.5"])).toBe("number");
    expect(inferFieldType(["true", "FALSE", ""])).toBe("boolean");
    expect(inferFieldType(["42", "abc"])).toBe("text");
    expect(inferFieldType(["", ""])).toBe("text");
  });

  it("infers image, audio and video columns from https links to such files, all of one kind", () => {
    expect(inferFieldType(["https://x.org/a.jpg", "", "https://x.org/b.PNG?w=200"])).toBe("image");
    expect(inferFieldType(["https://x.org/a.mp3", "https://x.org/b.wav"])).toBe("audio");
    expect(inferFieldType(["https://x.org/a.mp4", "https://x.org/b.webm"])).toBe("video");
    expect(inferFieldType(["https://x.org/a.mp4", "https://x.org/b.mp3"])).toBe("text");
    expect(inferFieldType(["https://x.org/a.mp4", "http://x.org/b.mp4"])).toBe("text");
    expect(inferFieldType(["https://www.youtube.com/watch?v=x"])).toBe("text");
  });

  it("takes an image, audio or video cell only if it is an https link, trimmed", () => {
    expect(parseFieldValue(" https://x.org/a.mp3 ", "audio")).toBe("https://x.org/a.mp3");
    expect(parseFieldValue("https://x.org/page", "video")).toBe("https://x.org/page");
    expect(parseFieldValue("", "image")).toBeNull();
    expect(parseFieldValue("http://x.org/a.mp3", "audio")).toBeUndefined();
    expect(parseFieldValue("a.jpg", "image")).toBeUndefined();
  });

  it("fits text into an image, audio or video field only if it is a link", () => {
    expect(valueMisfit("https://x.org/a.mp4", "video")).toBeNull();
    expect(valueMisfit(null, "video")).toBeNull();
    expect(valueMisfit("data:audio/ogg;base64,AA", "audio")).toBeNull();
    expect(valueMisfit("data:audio/ogg;base64,AA", "video")).toBe(
      `is video: "data:audio/ogg;base64,AA" isn't an https:// link`,
    );
    expect(valueMisfit(3, "image")).toBe("is image, got number (3)");
    expect(valueMisfit("https://x.org/a.mp4", "text")).toBeNull();
    const fields = [{ name: "clip", type: "audio" as const }];
    expect(checkUnitData({ clip: "https://x.org/a.mp3" }, fields)).toBeNull();
    expect(checkUnitData({ clip: "ftp://x.org/a.mp3" }, fields)).toBe(
      `Field 'clip' is audio: "ftp://x.org/a.mp3" isn't an https:// link`,
    );
  });

  it("parses cells as typed values; empty number/boolean cells are null", () => {
    expect(parseFieldValue("42", "number")).toBe(42);
    expect(parseFieldValue("", "number")).toBeNull();
    expect(parseFieldValue("x", "number")).toBeUndefined();
    expect(parseFieldValue("True", "boolean")).toBe(true);
    expect(parseFieldValue("", "text")).toBe("");
  });

  it("takes the fields of a first upload, refusing mixed types", () => {
    expect(
      fieldsOfUnits([
        { a: null, b: "x" },
        { a: 2, b: "y" },
      ]),
    ).toEqual({
      fields: [
        { name: "a", type: "number" },
        { name: "b", type: "text" },
      ],
    });
    expect(fieldsOfUnits([{ a: 1 }, { a: "x" }])).toHaveProperty("error");
  });

  it("checks later units against the fields", () => {
    const fields = [
      { name: "a", type: "number" as const },
      { name: "b", type: "text" as const },
    ];
    expect(checkUnitData({ a: 1, b: "x" }, fields)).toBeNull();
    expect(checkUnitData({ a: null, b: "x" }, fields)).toBeNull();
    expect(checkUnitData({ a: "1", b: "x" }, fields)).toMatch(/is number/);
    expect(checkUnitData({ a: 1 }, fields)).toMatch(/Missing field 'b'/);
    expect(checkUnitData({ a: 1, b: "x", c: 2 }, fields)).toMatch(/Unknown field 'c'/);
    // Any name is data, coder_set too
    expect(addedFields([{ a: 1, b: "x", coder_set: "anna" }], fields)).toEqual({
      fields: [{ name: "coder_set", type: "text" }],
    });
  });

  it("types answer columns as text, and lets them hold any value (cells like 3..5 or a|b)", () => {
    expect(fieldsOfUnits([{ answer_score: 3 }, { answer_score: "3..5" }])).toEqual({
      fields: [{ name: "answer_score", type: "text" }],
    });
    // Also a column typed number before: an answer-key cell fits
    const fields = [{ name: "answer_score", type: "number" as const }];
    expect(checkUnitData({ answer_score: "3..5" }, fields)).toBeNull();
    expect(checkUnitData({ feedback_score: 4 }, [{ name: "feedback_score", type: "text" as const }])).toBeNull();
    expect(isAnswerColumn("answer_")).toBe(false);
    expect(isAnswerColumn("score_answer")).toBe(false);
  });

  it("has only data types: sets are no fields", () => {
    expect(UnitsSpecSchema.safeParse({ fields: [{ name: "coder_set", type: "text" }] }).success).toBe(true);
    expect(UnitsSpecSchema.safeParse({ fields: [{ name: "coder_set", type: "set" }] }).success).toBe(false);
    expect(UnitsSpecSchema.safeParse({ fields: [{ name: "framing", type: "group" }] }).success).toBe(false);
  });
});

describe("field names", () => {
  it("turns column headers into valid, unique names", () => {
    expect(toUnitFieldName("Headline")).toBe("headline");
    expect(toUnitFieldName("Publication date (UTC)")).toBe("publication_date_utc");
    expect(toUnitFieldName("Café-naam")).toBe("cafe_naam");
    expect(toUnitFieldName("2nd text")).toBe("field_2nd_text");
    expect(toUnitFieldName("!!!")).toBe("field");
    expect(toUnitFieldName("text", new Set(["text", "text_2"]))).toBe("text_3");
    expect(fieldNameProblem("a b")).toMatch(/only letters/);
    expect(fieldNameProblem("ok_1")).toBeNull();
  });
});
