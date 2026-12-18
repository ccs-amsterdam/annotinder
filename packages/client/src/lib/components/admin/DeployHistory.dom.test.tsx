// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DeploymentVersion } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { deployedBy } from "../../admin/format";
import { DeployHistory } from "./DeployHistory";

afterEach(cleanup);

/** A client whose calls never answer: the table shows what is in the query cache. */
const silent = new Proxy({ studyId: 1 } as Record<string, unknown>, {
  get: (target, key: string) => (key in target ? target[key] : () => new Promise(() => {})),
}) as unknown as ResearcherApi;

const NO_UNITS = { added: 0, restored: 0, changed: 0, removed: 0, sets: false };

const deploy = (version: number, designVersionId: number, changes: Partial<DeploymentVersion["changes"]>) =>
  ({
    version,
    designVersionId,
    changes: { design: false, units: null, distribution: false, ...changes },
    client: { release: "0.11.0", commit: "abc" },
    deployedBy: "anna@uni.nl",
    deployedVia: "web",
    keyName: null,
    created: new Date(),
  }) as DeploymentVersion;

function history(deploys: DeploymentVersion[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["admin", "study", 1, "deployment", "versions"], deploys);
  queryClient.setQueryData(
    ["admin", "study", 1, "designVersions"],
    [
      { id: 10, immutable: true, note: "First version" },
      { id: 11, immutable: true, note: "Asks for age" },
    ],
  );
  render(
    <QueryClientProvider client={queryClient}>
      <DeployHistory client={silent} />
    </QueryClientProvider>,
  );
  const rows = within(screen.getByRole("table", { name: "Deploys" }))
    .getAllByRole("row")
    .slice(1);
  return rows.map((r) =>
    within(r)
      .getAllByRole("cell")
      .map((c) => c.textContent),
  );
}

describe("the deploy history", () => {
  it("is a table, newest first: what each deploy changed by part, the questions' note; the first is the first deploy", () => {
    const deploys = [
      deploy(3, 11, { units: { ...NO_UNITS, added: 2 }, distribution: true }),
      deploy(2, 11, { design: true }),
      deploy(1, 10, { design: true, units: { ...NO_UNITS, added: 5 }, distribution: true }),
    ];
    const rows = history(deploys);
    expect(rows.map((r) => [r[0], r[2], r[3]])).toEqual([
      ["#3", "Units: 2 addedCoders setup", ""],
      ["#2", "Questions v2", "Asks for age"],
      ["#1", "First deploy", "First version"],
    ]);
    expect(rows[0][4]).toBe(`${deployedBy(deploys[0]!)}on 0.11.0`);
  });
});
