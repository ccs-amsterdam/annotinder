import { describe, expect, it } from "vitest";
import { CSV_FORMULA_ADVICE, CSV_FORMULA_WARNING, readme } from "./exportReadme";

const at = new Date("2026-11-20T10:00:00Z");

describe("the download's README", () => {
  it("warns that CSV cells are as typed, and that a spreadsheet runs formulas", () => {
    const text = readme("Framing", at, true, "csv");
    expect(text).toContain(`WARNING: ${CSV_FORMULA_WARNING}`);
    expect(text).toContain(CSV_FORMULA_ADVICE);
    expect(CSV_FORMULA_WARNING).toContain("=, +, - or @");
  });

  it("as Excel: no warning, the cells are never formulas", () => {
    const text = readme("Framing", at, true, "xlsx");
    expect(text).not.toContain("WARNING");
    expect(text).toContain("never run as formulas");
  });

  it("says how coders are named, the details chosen, and how the participant id's hash is made (R, Python)", () => {
    const text = readme("Framing", at, true, "csv", { name: "include", participantId: "hash" });
    expect(text).toContain("pseudonym");
    expect(text).toContain("name (of a coder who signs in)");
    expect(text).toContain("participant_id_hash");
    expect(text).not.toContain("email (the address a coder signs in with)");
    expect(text).not.toContain("email_verified_at");
    expect(text).toContain('digest::digest(participant_id, algo = "sha256", serialize = FALSE)');
    expect(text).toContain('hashlib.sha256(participant_id.encode("utf-8")).hexdigest()');
    expect(text).toContain("pseudonymised, not anonymous");
  });

  it("with the email addresses, says when each was confirmed (email_verified_at)", () => {
    const text = readme("Framing", at, true, "csv", { email: "include" });
    expect(text).toContain("email (the address a coder signs in with), email_verified_at");
  });

  it("says what the columns about joining, units, blocking and conditions mean", () => {
    const text = readme("Framing", at, true);
    for (const column of ["joined_by", "coder_units", "coder_blocked", "first_completed", "<experiment>.assigned"])
      expect(text).toContain(column);
  });

  it("names every file of the download", () => {
    const text = readme("Framing", at, false);
    for (const file of [
      "annotations.csv",
      "sessions.csv",
      "coders.csv",
      "units.csv",
      "variables.csv",
      "designs/v<n>.json",
      "display_changes.csv",
      "devices.csv",
      "timings.csv",
      "deleted_coders.csv",
      "reset_answers.csv",
    ])
      expect(text).toContain(file);
  });
});
