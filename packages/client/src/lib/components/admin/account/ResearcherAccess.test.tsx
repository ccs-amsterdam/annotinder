import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MeResponse } from "@annotinder/contracts";
import type { ServerApi } from "../../../api/serverApi";
import { ResearcherAccess } from "./ResearcherAccess";

const me = (changes: Partial<MeResponse> = {}): MeResponse => ({
  email: "jane@uni.nl",
  name: "Jane Doe",
  accountUrl: null,
  role: "researcher",
  limits: {},
  usage: { studies: 0, units: 0 },
  researcherRequest: null,
  canRequestResearcher: true,
  twoFactor: { enabled: true, used: true, adminOff: false },
  stepUp: { until: null },
  linkNeeded: false,
  ...changes,
});

const text = (account: MeResponse) =>
  renderToStaticMarkup(<ResearcherAccess server={{} as ServerApi} me={account} onMe={() => {}} />).replace(
    /<[^>]+>/g,
    " ",
  );

describe("a researcher's use of their plan", () => {
  it("says what they have, then what their plan allows", () => {
    const html = text(me({ limits: { studies: 10, units: 50_000 }, usage: { studies: 3, units: 1240 } }));
    expect(html).toContain("You have 3 studies with 1,240 units.");
    expect(html).toContain("Your plan allows up to 10 studies and 50,000 units.");
  });

  it("without limits only what they have; with nothing and no limits, nothing", () => {
    const html = text(me({ usage: { studies: 1, units: 1 } }));
    expect(html).toContain("You have 1 study with 1 unit.");
    expect(html).not.toContain("plan");
    expect(text(me()).trim()).toBe("");
  });
});
