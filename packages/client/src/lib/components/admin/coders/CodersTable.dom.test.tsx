// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { CoderResponse } from "@annotinder/contracts";
import { coderColumns, DEFAULT_CODER_SORT } from "../../../admin/codersTable";
import { useSelection } from "../../lists/useSelection";
import { CodersTable } from "./CodersTable";

afterEach(cleanup);

const coder = (
  id: string,
  email: string | null,
  emailVerifiedAt: Date | null,
  extra: Partial<CoderResponse> = {},
): CoderResponse => ({
  coder: id,
  joinedBy: "invited",
  blockedAt: null,
  blockMessage: null,
  joinedAt: new Date(0),
  leftAt: null,
  access: "open",
  pseudoId: `pseudo-ID ${id}`,
  name: `Coder ${id}`,
  email,
  emailVerifiedAt,
  participantId: null,
  created: new Date("2026-11-01T10:00:00Z"),
  assigned: 0,
  assignedDraft: 0,
  draftDiffers: false,
  done: 0,
  remaining: 0,
  maxUnits: null,
  sessions: 0,
  groups: {},
  lastActive: null,
  lastSession: null,
  urlDetails: {},
  codingNow: false,
  ...extra,
});

function Table({ coders }: { coders: CoderResponse[] }) {
  const selection = useSelection(coders.map((c) => c.coder));
  return (
    <CodersTable
      coders={coders}
      columns={coderColumns(coders)}
      sort={DEFAULT_CODER_SORT}
      onSort={() => {}}
      selection={selection}
      actions={() => []}
    />
  );
}

/** The table with these coders; `row`: the row with this text. */
function table(coders: CoderResponse[]) {
  render(<Table coders={coders} />);
  return (text: string) => within(screen.getByText(text).closest("tr")!);
}
/** The column headers with a name (the first holds the checkbox for all). */
const headers = () =>
  screen
    .getAllByRole("columnheader")
    .map((th) => th.textContent)
    .filter(Boolean);

describe("the coders table", () => {
  it("marks who is coding now", () => {
    const row = table([coder("a1", null, null, { codingNow: true }), coder("b2", null, null)]);
    expect(row("Coder a1").getByText("Coding now")).toBeTruthy();
    expect(row("Coder b2").queryByText("Coding now")).toBeNull();
  });

  it("marks an email address the coder signed in with as confirmed, with when; others as not confirmed", () => {
    const confirmedAt = new Date("2026-11-03T09:00:00Z");
    const coders = [coder("a1", "anna@uni.nl", confirmedAt), coder("b2", "bob@uni.nl", null), coder("c3", null, null)];
    const row = table(coders);
    expect(row("anna@uni.nl").getByText("confirmed").title).toContain(confirmedAt.toLocaleString());
    expect(row("anna@uni.nl").queryByText("not confirmed")).toBeNull();
    expect(row("bob@uni.nl").getByText("not confirmed")).toBeTruthy();
    expect(row("Coder c3").queryByText(/confirmed/)).toBeNull();
  });

  it("says how each coder came in", () => {
    const row = table([
      coder("a1", "anna@uni.nl", null),
      coder("c3", null, null, { joinedBy: "participant_id", name: null, participantId: "P7" }),
      coder("d4", null, null, { joinedBy: "public", name: null }),
    ]);
    expect(headers()).toEqual(["Coder", "Email", "Joined", "Pseudo-ID", "Coded", "Access", "Last session", "Actions"]);
    expect(row("anna@uni.nl").getByText("Added by you")).toBeTruthy();
    expect(row("P7").getByText("Participant id")).toBeTruthy();
    expect(row("Public link")).toBeTruthy();
  });

  it("has no Email column when no coder signs in", () => {
    table([coder("d4", null, null, { joinedBy: "public" })]);
    expect(headers()).not.toContain("Email");
  });

  it("shows each coder's access; a blocked coder's with when and what they are told", () => {
    const blockedAt = new Date("2026-11-05T09:00:00Z");
    const blocked = { blockedAt, access: "blocked" as const, blockMessage: "We have enough answers." };
    const row = table([
      coder("a1", "anna@uni.nl", null, blocked),
      coder("b2", "bob@uni.nl", null),
      coder("c3", "carl@uni.nl", null, { access: "screened_out" }),
    ]);
    expect(headers()).toContain("Access");
    const badge = row("anna@uni.nl").getByText("Blocked");
    expect(badge.title).toContain(blockedAt.toLocaleString());
    expect(badge.title).toContain("We have enough answers.");
    expect(row("bob@uni.nl").getByText("Open")).toBeTruthy();
    expect(row("carl@uni.nl").getByText("Screened out")).toBeTruthy();
  });
});
