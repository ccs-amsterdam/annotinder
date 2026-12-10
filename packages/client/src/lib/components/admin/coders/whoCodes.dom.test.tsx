// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CoderKind, CoderResponse, DeleteCoders, StudyResponse, StudyWrite } from "@annotinder/contracts";
import { DEFAULT_CODER_SIGNUP, DEFAULT_REOPEN_MINUTES } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { UnusedExpertsNotice } from "./UnusedExpertsNotice";
import { CreateStudyDialog } from "../studyList/CreateStudyDialog";
import { StudySettings } from "../StudySettings";
import { WhoCodesSettings } from "./WhoCodesSettings";

// Who codes (expert coders or a crowd) is the study's: chosen on the Coders
// page (two cards) until the study's first deploy, which fixes it. A
// crowd's settings stay editable. Making a study and its Settings don't ask.

afterEach(cleanup);

const CROWD_OPTION = /Max. nr of coders/;
const STUDY = ["admin", "study", 1];

const expert = (coder: string, email: string | null = null): CoderResponse => ({
  coder,
  kind: "expert",
  pseudonym: `p ${coder}`,
  name: coder,
  email,
  created: new Date(0),
  assigned: null,
  assignedDraft: 0,
  draftDiffers: false,
  done: 0,
  remaining: null,
  sessions: 0,
  lastActive: null,
});

/** A page with its own query cache, holding what the server would have answered. */
function withCache(page: React.ReactNode, cached: [unknown[], unknown][] = []) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [key, data] of cached) queryClient.setQueryData(key, data);
  render(<QueryClientProvider client={queryClient}>{page}</QueryClientProvider>);
}

/** A client that answers only these calls: the others never do, so a page shows what is in the cache. */
const clientWith = (calls: Record<string, unknown>) =>
  new Proxy({ studyId: 1, ...calls } as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : () => new Promise(() => {})),
  }) as unknown as ResearcherApi;

const codersCache = (coders: CoderResponse[]): [unknown[], unknown] => [
  [...STUDY, "coders"],
  { coders, unassigned: { live: null, draft: 0 } },
];

const card = (name: RegExp) => screen.getByRole("radio", { name });

describe("who codes, on the Coders page", () => {
  /** The section in a study with this kind (deployed or not); its updateStudy. */
  function settings(start: Partial<StudyResponse>, deployed = false, coders: CoderResponse[] = []) {
    const updateStudy = vi.fn(async (_id: number, body: StudyWrite) => study({ ...start, ...body }));
    withCache(<WhoCodesSettings client={clientWith({ updateStudy })} />, [
      [STUDY, study(start)],
      [[...STUDY, "deployment"], deployed ? { designVersionId: 1 } : null],
      codersCache(coders),
    ]);
    return updateStudy;
  }

  it("not chosen: two cards, and choosing one saves the study's kind", async () => {
    const updateStudy = settings({});
    expect(card(/^Expert coders/).getAttribute("aria-checked")).toBe("false");
    expect(card(/^Crowd/).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/Choose who codes/)).toBeTruthy();
    expect(screen.queryByText(CROWD_OPTION)).toBeNull();
    fireEvent.click(card(/^Expert coders/));
    await waitFor(() => expect(updateStudy).toHaveBeenCalledWith(1, { name: "News", coderKind: "expert" }));
  });

  it("until the first deploy the kind can be changed; the kind it has is no change", async () => {
    const updateStudy = settings({ coderKind: "expert" });
    expect(screen.getByText(/until the study's first deploy/)).toBeTruthy();
    fireEvent.click(card(/^Expert coders/));
    expect(updateStudy).not.toHaveBeenCalled();
    fireEvent.click(card(/^Crowd/));
    await waitFor(() => expect(updateStudy).toHaveBeenCalledWith(1, { name: "News", coderKind: "crowd" }));
  });

  it("a crowd's settings are edited, then saved", async () => {
    const updateStudy = settings({ coderKind: "crowd" }, true);
    fireEvent.change(screen.getByPlaceholderText("no limit"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateStudy).toHaveBeenCalledWith(1, { name: "News", crowd: { maxCoders: 50 } }));
  });

  it("after the first deploy the kind is fixed: no way to choose the other", () => {
    settings({ coderKind: "expert" }, true);
    expect(screen.getByText("Expert coders")).toBeTruthy();
    expect(screen.getByText(/Fixed since the first deploy/)).toBeTruthy();
    expect(screen.queryAllByRole("radiogroup")).toHaveLength(0);
    expect(screen.queryByText(CROWD_OPTION)).toBeNull();
    cleanup();

    settings({ coderKind: "crowd" }, true);
    expect(screen.getByText("Crowd (one link)")).toBeTruthy();
    expect(screen.getByText(CROWD_OPTION)).toBeTruthy();
    expect(screen.queryAllByRole("radiogroup")).toHaveLength(0);
  });

  it("a crowd while the study has expert coders: says they aren't used, and can delete them", async () => {
    const deleteCoders = vi.fn(async (select: DeleteCoders) => ({ sessionIds: [], answers: 0, coders: select.coders }));
    withCache(<UnusedExpertsNotice client={clientWith({ deleteCoders })} kind="crowd" />, [
      codersCache([expert("anna", "anna@example.org"), expert("bob")]),
    ]);
    expect(screen.getByText("2 expert coders (with email addresses) aren't used by this study.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete them" }));
    expect(deleteCoders).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(deleteCoders).toHaveBeenCalledWith({ coders: ["anna", "bob"] }));
  });
});

describe("expert coders a study doesn't use", () => {
  const notice = (kind: CoderKind | null, coders: CoderResponse[]) =>
    withCache(<UnusedExpertsNotice client={clientWith({})} kind={kind} />, [codersCache(coders)]);

  it("are said with a crowd and when none is chosen, never with expert coders", () => {
    notice("crowd", [expert("anna"), expert("bob"), expert("carl")]);
    expect(screen.getByText("3 expert coders aren't used by this study.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete them" })).toBeTruthy();
    cleanup();
    notice(null, [expert("anna", "anna@example.org")]);
    expect(screen.getByText("1 expert coder (with an email address) isn't used by this study.")).toBeTruthy();
    cleanup();
    notice("expert", [expert("anna")]);
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    notice("crowd", [{ ...expert("P1"), kind: "crowd" }]);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

const study = (extra: Partial<StudyResponse> = {}): StudyResponse => ({
  id: 1,
  publicId: "abcdefghijkl",
  name: "News",
  archived: false,
  coderKind: null,
  crowd: {},
  created: new Date(0),
  reopenMinutes: DEFAULT_REOPEN_MINUTES,
  redirectUrls: {},
  coderSignup: DEFAULT_CODER_SIGNUP,
  ...extra,
});

describe("making a study", () => {
  it("asks for its name only: who codes is chosen on the Coders page", async () => {
    const createStudy = vi.fn(async (body: StudyWrite) => study({ name: body.name }));
    const onCreated = vi.fn();
    withCache(<CreateStudyDialog client={clientWith({ createStudy })} onClose={() => {}} onCreated={onCreated} />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create Study" });
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Coding news" } });
    expect(create.disabled).toBe(false);
    fireEvent.click(create);
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(createStudy).toHaveBeenCalledWith({ name: "Coding news", archived: false });
  });
});

describe("a study's settings", () => {
  it("don't have who codes, before or after the first deploy", async () => {
    for (const deployed of [study(), study({ coderKind: "expert" })]) {
      const updateStudy = vi.fn(async (_id: number, body: StudyWrite) => study({ ...body, archived: false }));
      withCache(<StudySettings client={clientWith({ updateStudy })} />, [
        [STUDY, deployed],
        [[...STUDY, "designVersions"], []],
      ]);
      expect(screen.queryByRole("radio", { name: /Expert coders|Crowd/ })).toBeNull();
      expect(screen.queryByText("Who codes")).toBeNull();
      fireEvent.change(screen.getByDisplayValue("News"), { target: { value: "Renamed" } });
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
      await waitFor(() => expect(updateStudy).toHaveBeenCalled());
      expect(updateStudy.mock.calls[0]![1]).not.toHaveProperty("coderKind");
      cleanup();
    }
  });
});
