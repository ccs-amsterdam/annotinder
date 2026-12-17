// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  DEFAULT_BLOCK_MESSAGE,
  type CoderResponse,
  type CodersUpdate,
  type DeleteCoders,
  type Distribution,
  type DistributionWrite,
  type LinkResponse,
  type SetGroupResponse,
  type StudyKind,
  type StudyResponse,
  type StudyWrite,
} from "@annotinder/contracts";
import { CodersPage } from "./CodersPage";
import { clientWith, coder, study, STUDY_KEY, withCache } from "./codersPageFixtures";

// The Coders page, simple first: who is in, how coders get units (the two
// ways of a team or a crowd), who the coders are in a line, and each
// coder's actions in their row's menu or, for the selected coders, in the
// bar above the table (`POST /coders/update`, `POST /coders/delete`, at once).

afterEach(cleanup);

const anna = coder("a1", { name: "Anna" });
const bob = coder("b2", { name: "Bob" });
const visitor = coder("d4", { name: null, email: null, joinedBy: "public", pseudoId: "calm green owl" });

/** The Coders page of a team (or a crowd) with these coders, how they get units (deployed; set up or not), group sets and links; its calls. */
function page(
  coders: CoderResponse[],
  kind: StudyKind = "team",
  distribution: Distribution = { mode: "own" },
  {
    groupSets = [],
    setUp = true,
    links = [],
    calls = {},
  }: { groupSets?: SetGroupResponse[]; setUp?: boolean; links?: LinkResponse[]; calls?: Record<string, unknown> } = {},
) {
  const updateCoders = vi.fn<(body: CodersUpdate) => Promise<{ coders: CoderResponse[] }>>(async () => ({ coders }));
  const deleteCoders = vi.fn<(body: DeleteCoders) => Promise<object>>(async () => ({}));
  const putDistribution = vi.fn<(body: DistributionWrite) => Promise<void>>(async () => {});
  const deleteSetGroup = vi.fn<(group: string) => Promise<void>>(async () => {});
  const onOpenSettings = vi.fn();
  const onOpenDeploy = vi.fn();
  const createCoders = vi.fn(async () => ({ coders: [] }));
  const updateStudy = vi.fn<(id: number, body: StudyWrite) => Promise<StudyResponse>>(async () => study({ kind }));
  const client = clientWith({
    updateCoders,
    deleteCoders,
    createCoders,
    putDistribution,
    updateStudy,
    deleteSetGroup,
    ...calls,
  });
  withCache(
    <CodersPage client={client} onOpenUnits={() => {}} onOpenSettings={onOpenSettings} onOpenDeploy={onOpenDeploy} />,
    [
      [STUDY_KEY, study({ kind })],
      [[...STUDY_KEY, "coders"], { coders, unassigned: { live: null, draft: 0 } }],
      [[...STUDY_KEY, "coders", "distribution"], { draft: distribution, deployed: distribution, setUp }],
      [[...STUDY_KEY, "units"], [{ id: "u1" }]],
      [[...STUDY_KEY, "sets", "draft"], groupSets],
      [[...STUDY_KEY, "links"], links],
    ],
  );
  return {
    updateCoders,
    deleteCoders,
    createCoders,
    putDistribution,
    updateStudy,
    deleteSetGroup,
    onOpenSettings,
    onOpenDeploy,
  };
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
/** Opens a coder's menu by its ⋯ button and picks an item. */
const fromMenu = (who: string, item: string) => {
  fireEvent.keyDown(button(`Actions for ${who}`), { key: "Enter" });
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: item }));
};
const select = (who: string) => fireEvent.click(screen.getByRole("checkbox", { name: `Select ${who}` }));
const bar = () => within(screen.getByRole("toolbar", { name: "Selected items" }));
const way = (name: string, group: string) =>
  within(screen.getByRole("radiogroup", { name: group })).getByRole<HTMLInputElement>("radio", { name });
const GROUPS = "Assign coders to unit groups?";
const DIVIDED = "How are units divided?";
const TAKE_PART = "How do coders take part?";
const JOIN = "Who can join?";
const teamWay = (name: string) => way(name, "How are units assigned to coders?");
const setupDialog = () => within(screen.getByRole("dialog", { name: "Set up the coders" }));
const save = () => setupDialog().getByRole<HTMLButtonElement>("button", { name: "Save" });
const groupSet = (name: string, groups: string[]): SetGroupResponse => ({
  name,
  sets: groups.map((g, i) => ({ name: g, unitIds: [i + 1], ordered: false })),
});
const openLink: LinkResponse = {
  label: "Open link",
  id: 1,
  studyId: 1,
  secret: "s3cret",
  uses: 4,
  created: new Date(0),
  revokedAt: null,
  retiredAt: null,
};

describe("the Coders page, simple first", () => {
  it("without coders: who the coders are in a line, with the way to Settings, and nothing about coders who are in", () => {
    const { onOpenSettings } = page([]);
    expect(screen.queryByText(/are in;|is in;/)).toBeNull();
    expect(screen.getByText(/Coders: a team: coders sign in ·/)).toBeTruthy();
    fireEvent.click(button("Contact person in Settings"));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it("with coders: how many are in, and how many can still continue", () => {
    page([anna, bob, coder("c3", { name: "Carla", access: "finished" })]);
    expect(screen.getByText("3 coders are in; 2 can still continue.")).toBeTruthy();
  });
});

describe("the link coders join by", () => {
  const retired: LinkResponse = { ...openLink, id: 0, secret: "old", retiredAt: new Date(0) };
  const linkMenu = () => {
    fireEvent.keyDown(button("Link actions"), { key: "Enter" });
    return within(screen.getByRole("menu"));
  };

  it("at the top: copy it, its status, and its menu with the earlier links", () => {
    page([], "team", { mode: "own" }, { links: [openLink, retired] });
    expect(button("Copy link")).toBeTruthy();
    expect(screen.getByText("open")).toBeTruthy();
    const items = linkMenu()
      .getAllByRole("menuitem")
      .map((i) => i.textContent);
    expect(items).toEqual(["New link…", "Revoke…", "Earlier links (1)"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Earlier links (1)" }));
    expect(screen.getByRole("dialog", { name: "Earlier links" })).toBeTruthy();
  });

  it("revokes after asking", async () => {
    const revokeLink = vi.fn(async () => undefined);
    page([], "team", { mode: "own" }, { links: [openLink], calls: { revokeLink } });
    fireEvent.click(linkMenu().getByRole("menuitem", { name: "Revoke…" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Revoke the link?" }));
    fireEvent.click(dialog.getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(revokeLink).toHaveBeenCalledWith(1));
  });

  it("a crowd's: the recruiter page in a dialog; a team has none", () => {
    page([], "crowd", { mode: "all" }, { links: [openLink] });
    fireEvent.click(button("Recruiter page"));
    expect(screen.getByRole("dialog", { name: "Recruiter page" })).toBeTruthy();
    cleanup();
    page([], "team", { mode: "own" }, { links: [openLink] });
    expect(screen.queryByRole("button", { name: "Recruiter page" })).toBeNull();
  });

  it("before the first deploy, says deploying makes it, with the way to Deploy", () => {
    const { onOpenDeploy } = page([], "crowd", { mode: "all" });
    expect(screen.getByText(/Your study gets its link when you deploy it/)).toBeTruthy();
    fireEvent.click(button("Open Deploy"));
    expect(onOpenDeploy).toHaveBeenCalled();
  });
});

describe("a team's setup", () => {
  it("before it: a line and Set up; Save once each question is answered", async () => {
    const { putDistribution, updateStudy } = page([], "team", { mode: "own" }, { setUp: false });
    expect(screen.getByText("Choose who can join and how units are assigned to coders.")).toBeTruthy();
    fireEvent.click(button("Set up"));
    expect(teamWay("I assign them").checked).toBe(false);
    expect(save().disabled).toBe(true);
    fireEvent.click(way("The coders I add", JOIN));
    expect(save().disabled).toBe(true);
    fireEvent.click(teamWay("I assign them"));
    fireEvent.click(save());
    await waitFor(() =>
      expect(putDistribution).toHaveBeenCalledWith({ distribution: { mode: "own", codersPerUnit: 1 } }),
    );
    expect(updateStudy).not.toHaveBeenCalled();
  });

  it("after it: a summary, and Change setup with the answers chosen; switching says what it does", async () => {
    const { putDistribution, updateStudy } = page([anna]);
    expect(screen.getByText("the coders you add")).toBeTruthy();
    expect(screen.getByText("no limit")).toBeTruthy();
    expect(screen.getByText("I assign them")).toBeTruthy();
    expect(screen.getByText("Max coders per unit")).toBeTruthy();
    fireEvent.click(button("Change setup"));
    expect(teamWay("I assign them").checked).toBe(true);
    fireEvent.click(teamWay("Automatically divide units"));
    expect(setupDialog().getByText(/Switching back means assigning them again/)).toBeTruthy();
    fireEvent.click(way("Anyone with the link", JOIN));
    fireEvent.change(screen.getByLabelText("Email domain"), { target: { value: "uni.nl" } });
    fireEvent.change(screen.getByLabelText("Most coders"), { target: { value: "20" } });
    fireEvent.click(save());
    await waitFor(() =>
      expect(putDistribution).toHaveBeenCalledWith({
        distribution: { mode: "divided", divide: { codersPerUnit: { min: 1 } } },
      }),
    );
    expect(updateStudy).toHaveBeenCalledWith(1, {
      name: "News",
      selfSignUp: { emailDomain: "uni.nl" },
      maxCoders: 20,
    });
  });
});

describe("a crowd's setup", () => {
  it("before it: every question unanswered; saved with the most coders; no Add coders", async () => {
    const { putDistribution, updateStudy } = page([], "crowd", { mode: "all" }, { setUp: false });
    expect(screen.queryByRole("button", { name: "Add coders" })).toBeNull();
    fireEvent.click(button("Set up"));
    for (const group of [GROUPS, DIVIDED, TAKE_PART])
      expect(
        within(screen.getByRole("radiogroup", { name: group })).queryByRole("radio", { checked: true }),
      ).toBeNull();
    fireEvent.click(way("No", GROUPS));
    fireEvent.click(way("Everyone codes all units", DIVIDED));
    expect(save().disabled).toBe(true);
    fireEvent.click(way("A single link", TAKE_PART));
    fireEvent.change(screen.getByLabelText("Most coders"), { target: { value: "200" } });
    fireEvent.click(save());
    await waitFor(() => expect(putDistribution).toHaveBeenCalledWith({ distribution: { mode: "all" } }));
    expect(updateStudy).toHaveBeenCalledWith(1, { name: "News", participantParam: null, maxCoders: 200 });
  });

  it("a crowd without coders says they come by the link", () => {
    page([], "crowd", { mode: "all" });
    expect(screen.getByText(/Coders appear here when they open the study's link/)).toBeTruthy();
  });

  it("without groups: no unit groups until Yes, which offers to assign them", async () => {
    page([visitor], "crowd", { mode: "all" });
    expect(screen.queryByRole("button", { name: "Assign groups…" })).toBeNull();
    fireEvent.click(button("Change setup"));
    expect(way("No", GROUPS).checked).toBe(true);
    fireEvent.click(way("Yes", GROUPS));
    expect(way("Everyone codes all units in their group", DIVIDED)).toBeTruthy();
    fireEvent.click(save());
    expect(await screen.findByRole("button", { name: "Assign groups…" })).toBeTruthy();
  });

  it("with groups: Yes, and No only once they are deleted", () => {
    page([visitor], "crowd", { mode: "all" }, { groupSets: [groupSet("tone", ["a", "b"])] });
    expect(screen.getByText("Everyone codes all units in their group")).toBeTruthy();
    fireEvent.click(button("Change setup"));
    expect(way("Yes", GROUPS).checked).toBe(true);
    expect(way("No", GROUPS).disabled).toBe(true);
    expect(within(screen.getByRole("radiogroup", { name: GROUPS })).getByTitle("Delete the groups first")).toBeTruthy();
  });

  it("individual links carry a participant id, in a URL parameter, personal data or not", async () => {
    const { updateStudy } = page([], "crowd", { mode: "all" });
    expect(screen.getByText("a single link")).toBeTruthy();
    fireEvent.click(button("Change setup"));
    expect(way("A single link", TAKE_PART).checked).toBe(true);
    fireEvent.click(way("Individual links with a participant id", TAKE_PART));
    fireEvent.change(screen.getByLabelText("URL parameter"), { target: { value: "PROLIFIC_PID" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "The participant id is personal data" }));
    fireEvent.click(save());
    await waitFor(() =>
      expect(updateStudy).toHaveBeenCalledWith(1, {
        name: "News",
        participantParam: { param: "PROLIFIC_PID", personalData: true },
        maxCoders: null,
      }),
    );
  });
});

describe("a crowd's group sets", () => {
  it("a group filters the coders", () => {
    const inA = coder("e5", { name: "Eva", groups: { tone: "a" } });
    const inB = coder("f6", { name: "Finn", groups: { tone: "b" } });
    page([inA, inB], "crowd", { mode: "all" }, { groupSets: [groupSet("tone", ["a", "b"])] });
    fireEvent.click(screen.getByTitle("a: 1 unit, 1 coder"));
    expect(screen.getByText(/The coders in group/).textContent).toBe(
      "The coders in group a of tone (1) · Show all coders",
    );
    expect(screen.getByText("Eva")).toBeTruthy();
    expect(screen.queryByText("Finn")).toBeNull();
    fireEvent.click(button("Show all coders"));
    expect(screen.getByText("Finn")).toBeTruthy();
  });

  it("a group set is deleted after confirming", async () => {
    const { deleteSetGroup } = page([visitor], "crowd", { mode: "all" }, { groupSets: [groupSet("tone", ["a", "b"])] });
    fireEvent.click(button("Delete group set tone"));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete group set tone?" }));
    expect(dialog.getByText("Its 2 groups go; the units stay. Deploying applies it.")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteSetGroup).toHaveBeenCalledWith("tone"));
  });
});

describe("adding coders", () => {
  it("a team adds coders by email address", async () => {
    const { createCoders } = page([anna]);
    fireEvent.click(button("Add coders"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "carla@uni.nl" } });
    fireEvent.click(button("Add 1 coder"));
    await waitFor(() => expect(createCoders).toHaveBeenCalledWith({ coders: [{ email: "carla@uni.nl" }] }));
  });
});

describe("blocking coders", () => {
  it("blocks a coder from their menu with the message they will see, and unblocks a blocked one", async () => {
    const { updateCoders } = page([anna, coder("b2", { name: "Bob", blockedAt: new Date(), access: "blocked" })]);
    fromMenu("Anna", "Block…");
    const dialog = within(screen.getByRole("dialog", { name: "Block Anna?" }));
    const message = dialog.getByRole<HTMLTextAreaElement>("textbox", { name: "What blocked coders see" });
    expect(message.value).toBe(DEFAULT_BLOCK_MESSAGE);
    fireEvent.change(message, { target: { value: "We have enough answers. Thank you!" } });
    fireEvent.click(dialog.getByRole("button", { name: "Block" }));
    await waitFor(() =>
      expect(updateCoders).toHaveBeenCalledWith({
        coders: ["a1"],
        blocked: true,
        blockMessage: "We have enough answers. Thank you!",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fromMenu("Bob", "Unblock");
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["b2"], blocked: false }));
  });

  it("blocks the selected coders at once, from the bar above the table", async () => {
    const { updateCoders } = page([anna, bob, visitor]);
    select("Anna");
    select("calm green owl");
    expect(bar().getByText("2 selected")).toBeTruthy();
    fireEvent.click(bar().getByRole("button", { name: "Block…" }));
    const dialog = within(screen.getByRole("dialog", { name: "Block 2 coders?" }));
    fireEvent.click(dialog.getByRole("button", { name: "Block" }));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["a1", "d4"], blocked: true }));
  });

  it("the bar offers Unblock only when a blocked coder is selected, and unblocks only those", async () => {
    const blocked = coder("b2", { name: "Bob", blockedAt: new Date(), access: "blocked" });
    const { updateCoders } = page([anna, blocked]);
    select("Anna");
    expect(bar().queryByRole("button", { name: "Unblock" })).toBeNull();
    select("Bob");
    fireEvent.click(bar().getByRole("button", { name: "Unblock" }));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["b2"], blocked: false }));
  });
});

describe("deleting coders", () => {
  it("deletes the selected coders after confirming", async () => {
    const { deleteCoders } = page([anna, bob]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all coders" }));
    fireEvent.click(bar().getByRole("button", { name: "Delete…" }));
    const dialog = within(screen.getByRole("dialog", { name: "Delete these coders' data?" }));
    fireEvent.click(dialog.getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(deleteCoders).toHaveBeenCalledWith({ coders: ["a1", "b2"] }));
  });

  it("has no tabs; a coder's last session, or Coding now, and their sessions from their menu", async () => {
    const seen = new Date("2026-11-03T09:00:00Z");
    page([
      coder("a1", { name: "Anna", sessions: 1, lastSession: seen }),
      coder("b2", { name: "Bob", codingNow: true }),
    ]);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Last session" })).toBeTruthy();
    expect(within(screen.getByText("Bob").closest("tr")!).getByText("Coding now")).toBeTruthy();
    fireEvent.keyDown(button("Actions for Bob"), { key: "Enter" });
    expect(
      within(screen.getByRole("menu")).getByRole("menuitem", { name: "Sessions…" }).hasAttribute("data-disabled"),
    ).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fromMenu("Anna", "Sessions…");
    expect(await screen.findByRole("dialog", { name: "Sessions of Anna" })).toBeTruthy();
  });
});
