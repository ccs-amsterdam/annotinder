// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { CoderResponse } from "@annotinder/contracts";
import { DEFAULT_CODER_SORT } from "../../../admin/codersTable";
import { CodersTable } from "./CodersTable";

afterEach(cleanup);

const coder = (id: string, email: string | null, emailVerifiedAt: Date | null): CoderResponse => ({
  coder: id,
  kind: "expert",
  pseudonym: `pseudonym ${id}`,
  name: `Coder ${id}`,
  email,
  emailVerifiedAt,
  participantId: null,
  created: new Date("2026-11-01T10:00:00Z"),
  sets: [],
  assigned: 0,
  assignedDraft: 0,
  draftDiffers: false,
  done: 0,
  remaining: 0,
  sessions: 0,
  lastActive: null,
});

describe("the coders table", () => {
  it("marks an email address the coder signed in with as confirmed, with when; others as not confirmed", () => {
    const confirmedAt = new Date("2026-11-03T09:00:00Z");
    const coders = [coder("a1", "anna@uni.nl", confirmedAt), coder("b2", "bob@uni.nl", null), coder("c3", null, null)];
    render(
      <CodersTable kind="expert" coders={coders} sort={DEFAULT_CODER_SORT} onSort={() => {}} actions={() => null} />,
    );
    const row = (text: string) => within(screen.getByText(text).closest("tr")!);
    expect(row("anna@uni.nl").getByText("confirmed").title).toContain(confirmedAt.toLocaleString());
    expect(row("anna@uni.nl").queryByText("not confirmed")).toBeNull();
    expect(row("bob@uni.nl").getByText("not confirmed")).toBeTruthy();
    expect(row("Coder c3").queryByText(/confirmed/)).toBeNull();
  });
});
