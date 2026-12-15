import { describe, expect, it } from "vitest";
import type { CoderDeletion } from "@annotinder/contracts";
import { allChosen, detailsOf, participantHashes, sha256Hex } from "./coderDetails";
import type { ExportedCoder } from "./rawExport";

const coder = (extra: Partial<ExportedCoder>): ExportedCoder => ({
  coder: "k7m2q9xt",
  joinedBy: "invited",
  pseudoId: "fast blue heron",
  created: "2026-01-01T00:00:00.000Z",
  ...extra,
});

describe("coders' details in the download", () => {
  it("are asked about for the details the coders have", () => {
    expect(detailsOf([coder({ name: "Anna" }), coder({ email: "a@uni.nl" })])).toEqual(["name", "email"]);
    expect(detailsOf([coder({ joinedBy: "participant_id", participantId: "P1" })])).toEqual(["participantId"]);
    expect(detailsOf([coder({})])).toEqual([]);
    expect(detailsOf([coder({ urlDetails: { panel: "x" } })])).toEqual([]);
    expect(detailsOf([coder({ personalUrlDetails: { age: "34" } })])).toEqual(["urlDetails"]);
    const logged = [{ participantId: "P9" } as CoderDeletion];
    expect(detailsOf([coder({})], logged)).toEqual(["participantId"]);
    // The address a session signed in with asks about email addresses too
    expect(detailsOf([coder({})], [], [{ email: "c@uni.nl" }])).toEqual(["email"]);
  });

  it("need a choice each, with no default; names and addresses have no hash", () => {
    expect(allChosen(["name", "participantId"], { name: "include" })).toBe(false);
    expect(allChosen(["name", "participantId"], { name: "leave", participantId: "hash" })).toBe(true);
    expect(allChosen(["name"], { name: "hash" })).toBe(false);
    expect(allChosen([], {})).toBe(true);
  });

  it("hash a participant id exactly as stored: SHA-256, hexadecimal", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const hashes = await participantHashes(
      [coder({ participantId: "P1" })],
      [{ participantId: "p1" } as CoderDeletion, { participantId: null } as CoderDeletion],
    );
    expect([...hashes.keys()]).toEqual(["P1", "p1"]);
    expect(hashes.get("P1")).not.toBe(hashes.get("p1"));
  });
});
