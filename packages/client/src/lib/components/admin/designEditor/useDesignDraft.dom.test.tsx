// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DesignItem, DesignVersion, TopLevelItem } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { keyOf } from "../../../codebook/tree";
import { useDesignDraft } from "./useDesignDraft";

// The editor's draft when a colleague saves a newer version meanwhile (a
// live update): taken over without unsaved edits, kept out with them; the
// editor says which (`newer`, LiveUpdateBanner).

afterEach(cleanup);

const question = (name: string, text = "?") =>
  ({ type: "question", name, variable: { type: "confirm", question: text } }) as unknown as TopLevelItem;

const version = (revision: number, text: string): DesignVersion => ({
  id: 3,
  note: null,
  created: new Date(0),
  updated: new Date(2026, 0, 5, 10, 42),
  updatedBy: "ann@uni.nl",
  revision,
  immutable: false,
  valid: true,
  studyId: 7,
  formatVersion: 1,
  items: [question("a", text)],
  units: { fields: [] },
  session: {},
  public: null,
});

function editor() {
  const client = { studyId: 7, getUnitFields: async () => [] } as unknown as ResearcherApi;
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    ({ version }) => useDesignDraft({ client, join: null, version, readOnly: false, onSaved: () => {} }),
    { wrapper, initialProps: { version: version(1, "First?") } },
  );
}

/** The question `a`, reworded in the editor. */
function reword(draft: ReturnType<typeof useDesignDraft>, text: string) {
  const a = draft.items.find((i) => (i as DesignItem).type === "question")!;
  act(() => draft.update(keyOf(a)!, { ...question("a", text), _key: keyOf(a) } as unknown as DesignItem));
}

describe("useDesignDraft and a newer saved version", () => {
  it("takes it over without unsaved edits, and says so", () => {
    const { result, rerender } = editor();
    rerender({ version: version(2, "Theirs?") });
    expect(result.current.newer).toMatchObject({ by: "ann@uni.nl", kept: false });
    expect(JSON.stringify(result.current.cleanItems)).toContain("Theirs?");
    act(() => result.current.dismissNewer());
    expect(result.current.newer).toBeNull();
  });

  it("keeps unsaved edits and says a newer version is out there; takes it once the edits are undone", () => {
    const { result, rerender } = editor();
    reword(result.current, "Mine?");
    rerender({ version: version(2, "Theirs?") });
    expect(result.current.newer).toMatchObject({ by: "ann@uni.nl", kept: true });
    expect(JSON.stringify(result.current.cleanItems)).toContain("Mine?");
    expect(result.current.dirty).toBe(true);
    act(() => result.current.revertAll());
    expect(result.current.newer).toMatchObject({ kept: false });
    expect(JSON.stringify(result.current.cleanItems)).toContain("Theirs?");
  });
});
