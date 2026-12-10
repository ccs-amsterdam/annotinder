// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DeploymentResponse, DeploymentWrite, DesignVersion, TopLevelItem } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { useDeploy } from "../../admin/queries";
import { DeployPanel } from "./DeployPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const question = (name: string) => ({ type: "question", name, variable: { type: "confirm", question: "Agree?" } });

const version = (id: number, immutable: boolean, items: object[], note: string | null = null): DesignVersion =>
  ({
    id,
    studyId: 1,
    note,
    formatVersion: 1,
    created: new Date(0),
    updated: new Date(0),
    updatedBy: null,
    revision: 1,
    immutable,
    valid: true,
    items: items as TopLevelItem[],
    units: { fields: [] },
    session: {},
    public: null,
  }) as DesignVersion;

const LIVE = version(1, true, [question("consent")]);
const DRAFT = version(2, false, [question("consent"), question("age")]);
const NO_UNIT_CHANGES = { added: 0, changed: 0, removed: 0, sets: false };

/** A client whose calls never answer: the panel shows what is in the query cache. */
const silent = new Proxy({ studyId: 1 } as Record<string, unknown>, {
  get: (target, key: string) => (key in target ? target[key] : () => new Promise(() => {})),
}) as unknown as ResearcherApi;

type OnDeploy = Parameters<typeof DeployPanel>[0]["onDeploy"];

/** The deploy panel of a study, with these draft unit changes waiting. */
function panel(
  props: {
    version?: DesignVersion | null;
    live?: DesignVersion | null;
    onDeploy?: OnDeploy;
    experts?: string[];
    /** Who codes in the study (default: a crowd). */
    kind?: "expert" | "crowd";
  },
  units: Partial<typeof NO_UNIT_CHANGES> = {},
) {
  const { version: draft = DRAFT, live = LIVE } = props;
  const onDeploy = vi.fn<OnDeploy>(props.onDeploy ?? (async () => {}));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const study = ["admin", "study", 1, "deployment"];
  queryClient.setQueryData(study, live ? { designVersionId: live.id, newUnitsMessage: "{n} more for you" } : null);
  queryClient.setQueryData([...study, "pending"], {
    units: { ...NO_UNIT_CHANGES, ...units },
    designVersionId: draft?.id ?? null,
  });
  queryClient.setQueryData(["admin", "study", 1], { id: 1, coderKind: props.kind ?? "crowd", crowd: {} });
  // The study's expert coders, as the Coders page lists them
  const coders = (props.experts ?? []).map((coder) => ({ coder, kind: "expert", email: null }));
  queryClient.setQueryData(["admin", "study", 1, "coders"], { coders, unassigned: { live: null, draft: 0 } });
  render(
    <QueryClientProvider client={queryClient}>
      <DeployPanel
        client={silent}
        studyReopenMinutes={null}
        version={draft}
        versionNumber={2}
        live={live}
        liveNumber={live ? 1 : null}
        onDeploy={onDeploy}
      />
    </QueryClientProvider>,
  );
  const deploy = () => screen.getByRole<HTMLButtonElement>("button", { name: "Deploy" });
  /** Clicks Deploy, and gives what was deployed. */
  const deployed = async () => {
    fireEvent.click(deploy());
    await waitFor(() => expect(onDeploy).toHaveBeenCalled());
    return onDeploy.mock.lastCall!;
  };
  return { onDeploy, deploy, deployed };
}

const box = (label: RegExp) => screen.getByText(label).querySelector<HTMLInputElement>("input")!;

describe("the deploy panel", () => {
  it("deploys the design draft and the draft units, with the note it suggests from what changed", async () => {
    const { deployed } = panel({}, { added: 3 });
    expect(screen.getByText(/Units and sets: 3 added/)).toBeTruthy();
    const [design, note, units, settings] = await deployed();
    expect(design).toBe(DRAFT);
    expect(note).not.toBe("");
    expect(screen.getByLabelText<HTMLTextAreaElement>(/What changed\?/).value).toBe(note);
    expect(units).toBe(true);
    // Nothing asked: the settings stay as they are
    expect(settings).toEqual({});
  });

  it("units only: with the design left out, the live version stays and the draft stays a draft", async () => {
    const { deployed } = panel({}, { changed: 2 });
    fireEvent.click(box(/Design v2/));
    expect(screen.getByText("The draft stays a draft, for a later deploy.")).toBeTruthy();
    const [design, , units] = await deployed();
    expect(design).toBeNull();
    expect(units).toBe(true);
  });

  it("the design only: the units left out stay drafts", async () => {
    const { deployed } = panel({}, { added: 1, sets: true });
    fireEvent.click(box(/Units and sets/));
    expect(screen.getByText("The units stay drafts, for a later deploy.")).toBeTruthy();
    const [design, , units] = await deployed();
    expect(design).toBe(DRAFT);
    expect(units).toBe(false);
  });

  it("without unit changes only the design is deployed; with nothing left to deploy, Deploy is off", async () => {
    const { deploy, deployed } = panel({});
    expect(screen.getByText("Units and sets: no changes")).toBeTruthy();
    fireEvent.click(box(/Design v2/));
    expect(deploy().disabled).toBe(true);
    fireEvent.click(box(/Design v2/));
    const [, , units] = await deployed();
    expect(units).toBe(false);
  });

  it("without a design draft: the live version stays, the units can go", async () => {
    const { deployed } = panel({ version: null }, { removed: 4 });
    expect(screen.getByText("Design: v1 stays")).toBeTruthy();
    const [design, , units] = await deployed();
    expect(design).toBeNull();
    expect(units).toBe(true);
  });

  it("a note typed by hand is the one deployed (trimmed); a version's own note is where it starts", async () => {
    const { deployed } = panel({ version: { ...DRAFT, note: "Asks for age" } });
    const note = screen.getByLabelText<HTMLTextAreaElement>(/What changed\?/);
    expect(note.value).toBe("Asks for age");
    fireEvent.change(note, { target: { value: "  Asks the coder's age  " } });
    expect((await deployed())[1]).toBe("Asks the coder's age");
  });

  it("a refused deploy says why, keeps the changed note, and can be tried again", async () => {
    let refuse = true;
    const { onDeploy, deploy } = panel({
      onDeploy: async () => {
        if (refuse) throw new Error("The design has errors: fix them first");
      },
    });
    fireEvent.change(screen.getByLabelText(/What changed\?/), { target: { value: "My note" } });
    fireEvent.click(deploy());
    expect(await screen.findByText("The design has errors: fix them first")).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/What changed\?/).value).toBe("My note");
    expect(deploy().disabled).toBe(false);
    refuse = false;
    fireEvent.click(deploy());
    await waitFor(() => expect(onDeploy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("The design has errors: fix them first")).toBeNull());
    expect(onDeploy.mock.lastCall![1]).toBe("My note");
  });

  it("the message for coders who get new units: deployed only when it was changed; emptied: none", async () => {
    const { deployed } = panel({}, { added: 2 });
    const message = screen.getByLabelText<HTMLInputElement>("Message for coders who get new units");
    expect(message.value).toBe("{n} more for you");
    fireEvent.change(message, { target: { value: "  " } });
    expect((await deployed())[3]).toEqual({ newUnitsMessage: null });
  });

  it("the first deploy: design and units go without asking; it asks whether coders lose access, recommended by kind", async () => {
    const { deployed } = panel({ live: null }, { added: 10 });
    expect(screen.getByText(/This study is not deployed yet, so coders cannot see it/)).toBeTruthy();
    expect(screen.queryByText(/Design v2/)).toBeNull();
    expect(screen.queryByText(/Units and sets/)).toBeNull();
    expect(screen.getByText("When coders finish a study, should they lose access?")).toBeTruthy();
    // A crowd: losing access is recommended
    expect(screen.getByText(/Recommended because this study uses crowd coders/)).toBeTruthy();
    const [design, note, units, settings] = await deployed();
    expect([design, note, units]).toEqual([DRAFT, "First version", true]);
    expect(settings).toHaveProperty("reopenMinutes");
  });
});

describe("a crowd's first deploy with expert coders left", () => {
  const said = () => screen.queryByText(/used and will be deleted/);

  it("says beforehand that they aren't used and will be deleted", () => {
    panel({ live: null, experts: ["anna", "bob", "carl"] });
    expect(said()?.textContent).toContain("3 expert coders aren't used and will be deleted");
  });

  it("says nothing without expert coders, when expert coders code, or at a later deploy", () => {
    panel({ live: null });
    expect(said()).toBeNull();
    cleanup();
    panel({ live: null, kind: "expert", experts: ["anna"] });
    expect(said()).toBeNull();
    cleanup();
    panel({ experts: ["anna"] });
    expect(said()).toBeNull();
  });
});

describe("deploying", () => {
  const deployment = { designVersionId: 2, active: true } as unknown as DeploymentResponse;

  it("keeps a paused study paused: the deploy asks the server whether it is live", async () => {
    const sent: DeploymentWrite[] = [];
    const client = {
      studyId: 1,
      getDeployment: async () => ({ ...deployment, active: false }),
      putDeployment: async (write: DeploymentWrite) => {
        sent.push(write);
        return deployment;
      },
    } as unknown as ResearcherApi;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeploy(client), { wrapper });
    expect(await act(() => result.current({ designVersionId: 2, units: true }))).toBe(deployment);
    expect(sent).toEqual([{ designVersionId: 2, units: true, active: false }]);
  });
});
