// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { LinkResponse, StudyResponse } from "@annotinder/contracts";
import { clientWith, study, STUDY_KEY, withCache } from "../coders/codersPageFixtures";
import { HowCodersJoin } from "./HowCodersJoin";

afterEach(cleanup);

const link: LinkResponse = {
  label: "Open link",
  id: 1,
  studyId: 1,
  secret: "s3cret",
  uses: 0,
  created: new Date(0),
  revokedAt: null,
  retiredAt: null,
};

/** The block after this many deploys, for this study. */
function block(extra: Partial<StudyResponse>, deploys = 1) {
  const onOpenCoders = vi.fn();
  withCache(<HowCodersJoin client={clientWith({})} onOpenCoders={onOpenCoders} />, [
    [STUDY_KEY, study(extra)],
    [[...STUDY_KEY, "links"], [link]],
    [[...STUDY_KEY, "deployment", "versions"], Array.from({ length: deploys }, (_, i) => ({ version: i + 1 }))],
  ]);
  return onOpenCoders;
}

describe("how coders join, on the Deploy page", () => {
  it("a crowd with a participant id: share the link, with each participant's id in it", () => {
    const onOpenCoders = block({ kind: "crowd", participantParam: { param: "PROLIFIC_PID" } });
    expect(screen.getByText("Share this link:")).toBeTruthy();
    expect(screen.getByText("PROLIFIC_PID=<participant id>")).toBeTruthy();
    expect(screen.getByText(/abcdefghijkl\?link=s3cret&PROLIFIC_PID=<participant id>/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More on the Coders page" }));
    expect(onOpenCoders).toHaveBeenCalled();
  });

  it("a crowd by a single link needs no id", () => {
    block({ kind: "crowd" });
    expect(screen.getByText("Anyone with it can take part: no id needed.")).toBeTruthy();
  });

  it("a team: the Code page or the link; with sign-up, anyone at the domain", () => {
    block({ kind: "team" });
    expect(screen.getByText(/Coders you added find the study on their Code page/)).toBeTruthy();
    cleanup();
    block({ kind: "team", selfSignUp: { emailDomain: "uni.nl" } });
    expect(screen.getByText("Anyone with this link can join with an address at uni.nl:")).toBeTruthy();
  });

  it("after later deploys, only the link", () => {
    block({ kind: "crowd" }, 2);
    expect(screen.queryByText("Share this link:")).toBeNull();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  });
});
