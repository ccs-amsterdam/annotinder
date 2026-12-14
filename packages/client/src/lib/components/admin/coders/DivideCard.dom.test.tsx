// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { DeploymentStatus, Distribution, DistributionWrite } from "@annotinder/contracts";
import { clientWith, study, STUDY_KEY, withCache } from "./codersPageFixtures";
import { DivideCard } from "./DivideCard";
import { queueProgressText } from "./distributionText";

afterEach(cleanup);

/** The card with this draft (and deployed) distribution, and a client that saves it. */
function card(draft: Distribution, deployed: Distribution | null = null, status?: DeploymentStatus) {
  const putDistribution = vi.fn(async (body: DistributionWrite) => ({ draft: body.distribution, deployed, inUse: [] }));
  withCache(<DivideCard client={clientWith({ putDistribution })} />, [
    [STUDY_KEY, study({ join: { signIn: false } })],
    [[...STUDY_KEY, "coders", "distribution"], { draft, deployed, inUse: [] }],
    [
      [...STUDY_KEY, "units"],
      [{ id: 1 }, { id: 2 }],
    ],
    [[...STUDY_KEY, "deployment"], deployed ? { designVersionId: 1 } : null],
    [[...STUDY_KEY, "deployment", "status"], status],
    [[...STUDY_KEY, "designVersions"], []],
  ]);
  return putDistribution;
}

const source = (extra: Partial<DeploymentStatus["sources"][number]>) => ({
  loop: "loop",
  title: "Topics",
  set: "queue",
  queue: "shared" as const,
  totalUnits: 400,
  completeUnits: 120,
  fullUnits: 30,
  stoppedUnits: 0,
  startedUnits: 200,
  leasedUnits: 4,
  codings: 300,
  coders: 50,
  ...extra,
});

describe("the numbers of units that still need coders, on the Coders page", () => {
  it("is there only when the draft has them", () => {
    card({ mode: "all" });
    expect(screen.queryByRole("region", { name: "Units that still need coders" })).toBeNull();
  });

  it("saves the numbers into the draft, keeping the way", async () => {
    const put = card({ mode: "mixed", divide: { codersPerUnit: { min: 1 } } });
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Coders per unit"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Max coders per unit"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Units in a batch"), { target: { value: "20" } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith({
        distribution: { mode: "mixed", divide: { codersPerUnit: { min: 2, max: 3 }, batchSize: 20 } },
      }),
    );
  });

  it("says when the saved numbers aren't deployed, and shows the deployed queue's progress", () => {
    const deployed: Distribution = { mode: "divided", divide: { codersPerUnit: { min: 2, max: 3 } } };
    card({ mode: "divided", divide: { codersPerUnit: { min: 2 } } }, deployed, {
      deploymentId: "x",
      version: 1,
      active: true,
      coders: 50,
      sources: [source({})],
    });
    expect(screen.getByText("Saved; deploy to apply it.")).toBeTruthy();
    expect(screen.getByText("120 of 400 units have at least 2 coders; 30 of them have 3, the most.")).toBeTruthy();
  });
});

describe("a queue's progress in words", () => {
  it("says how many units have their least coders, and the most; stopped units apart", () => {
    expect(queueProgressText(source({ completeUnits: 1, fullUnits: 1 }), { codersPerUnit: { min: 1 } })).toBe(
      "1 of 400 units has at least 1 coder.",
    );
    expect(
      queueProgressText(source({ completeUnits: 50, fullUnits: 20, stoppedUnits: 12 }), {
        codersPerUnit: { min: 2, max: 5 },
      }),
    ).toBe("38 of 400 units have at least 2 coders; 8 of them have 5, the most. 12 other units stopped.");
  });
});
