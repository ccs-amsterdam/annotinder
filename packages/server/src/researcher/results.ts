import { Hono } from "hono";
import type { Server, Env } from "../context.js";
import { HttpError } from "../shared/http.js";
import { fileToken, LINK_SECONDS } from "../shared/files.js";
import { ensureResultsExport } from "../shared/resultsExport.js";
import { maySeeCoderDetails } from "./coders.js";
import { agreement } from "../shared/results/agreement.js";
import { answerCounts } from "../shared/results/answerCounts.js";
import { resultCoders } from "../shared/results/resultCoders.js";
import { resultUnit, resultUnits } from "../shared/results/resultUnits.js";
import { ResultsCache } from "../shared/results/resultsCache.js";
import type { ResultsUnit } from "@annotinder/contracts";
import { mayUse, requireStudyUser } from "./auth.js";
import { idParam } from "../shared/request.js";

/** A unit's answers without the unit's data: no versions, and spans without the text they mark. */
function withoutUnitData(unit: ResultsUnit): ResultsUnit {
  return {
    ...unit,
    unitData: false,
    versions: [],
    answers: unit.answers.map((a) =>
      a.value.spans
        ? {
            ...a,
            value: {
              ...a.value,
              spans: a.value.spans.map((s) => ({ ...s, slices: s.slices.map((sl) => ({ ...sl, text: "" })) })),
            },
          }
        : a,
    ),
  };
}

// The researcher's look at the answers so far (contracts results.ts): counts
// per question, agreement per unit-loop question, the units coders disagree
// on, and the coders. Live answers only, under the deployed design's
// questions (shared/results/).

export function results(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  const cache = new ResultsCache();
  const { db } = server;
  // Counts per value: the design's codes with studies:read, values coders or units wrote with results:read
  app.get("/study/:studyId/results/answers", requireStudyUser(server, "READ", "studies:read"), (c) => {
    const withOpen = mayUse(c, "results:read");
    return cache.respond(c, db, withOpen ? "answers" : "answers-codes", async () => ({
      questions: await answerCounts(db, c.get("studyId"), { withOpen }),
    }));
  });
  app.get("/study/:studyId/results/agreement", requireStudyUser(server, "READ", "studies:read"), (c) =>
    cache.respond(c, db, "agreement", async () => ({ questions: await agreement(db, c.get("studyId")) })),
  );
  app.get("/study/:studyId/results/units", requireStudyUser(server, "READ", "studies:read"), (c) =>
    cache.respond(c, db, "units", async () => ({ units: await resultUnits(db, c.get("studyId")) })),
  );
  // A unit's answers, every coder's; the unit as its coders saw it only with units:read
  // (else no versions and spans without their text: they quote the unit)
  app.get("/study/:studyId/results/units/:unitId", requireStudyUser(server, "READ", "results:read"), async (c) => {
    const unitId = idParam(c, "unitId");
    const unitData = mayUse(c, "units:read");
    return cache.respond(c, db, `unit-${unitId}${unitData ? "" : "-answers"}`, async () => {
      const found = await resultUnit(db, c.get("studyId"), unitId);
      if (!found) throw new HttpError(404, "Unit not found");
      return unitData ? found : withoutUnitData(found);
    });
  });
  // The raw export (shared/resultsExport.ts): written or reused, then a download link
  // The units' data in it only with units:read (else their ids and hashes, to join the answers)
  app.post("/study/:studyId/results/export", requireStudyUser(server, "READ", "results:read"), async (c) => {
    const { key, size, filename } = await ensureResultsExport(server.db, server.files, c.get("studyId"), {
      details: maySeeCoderDetails(c),
      unitData: mayUse(c, "units:read"),
    });
    const expires = Date.now() + LINK_SECONDS * 1000;
    return c.json({
      url: `/api/files/${fileToken(server.secret, key, filename, expires)}`,
      expires: new Date(expires),
      size,
    });
  });
  app.get("/study/:studyId/results/coders", requireStudyUser(server, "READ", "studies:read"), (c) =>
    cache.respond(c, db, "coders", async () => ({ coders: await resultCoders(db, c.get("studyId")) })),
  );
  return app;
}
