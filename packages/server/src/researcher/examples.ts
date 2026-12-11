import { Hono, type Context } from "hono";
import { StudyFromExampleSchema, RecipeSchema, withFormatSettings } from "@annotinder/contracts";
import { z } from "zod";
import type { Server, Env } from "../context.js";
import { checkScope, requireResearcher } from "./auth.js";
import { addToKeyStudies, checkNewStudy } from "./study.js";
import { HttpError } from "../shared/http.js";
import { createStudyFromExample, listExamples } from "../examples.js";
import { toStudyResponse } from "../shared/studies.js";
import { deployedJoin } from "../shared/join.js";
import { createStudyFromRecipe } from "../shared/recipes.js";
import { parseJson } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";

// New studies made for the researcher, owned by them like any study they
// create: from an example, and from a recipe, as importing a design file writes one
// (docs/examples.md).
export function examples(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/examples", requireResearcher(server, { scope: "studies:read" }), (c) => c.json(listExamples()));

  /** The new study's owner, within their limit on studies; development headers keep the bootstrap rule (a study without study users is open). */
  async function owner(c: Context<Env>) {
    const researcher = c.get("researcher");
    const ownerId = researcher.userId;
    await checkNewStudy(db, researcher);
    return { ownerId, ownerIsAdmin: !researcher.devRole };
  }

  app.post(
    "/study/from-example",
    requireResearcher(server, { role: "researcher", scope: "studies:create" }),
    async (c) => {
      const body = await parseJson(c, StudyFromExampleSchema);
      const study = await createStudyFromExample(db, body.example, {
        name: body.name,
        ...(await owner(c)),
      });
      await addToKeyStudies(db, c.get("researcher"), study.id);
      noteChange(c, "study_created", { example: body.example }, study.id);
      return c.json(toStudyResponse(study, await deployedJoin(db, study.id)), 201);
    },
  );

  app.post(
    "/study/from-recipe",
    requireResearcher(server, { role: "researcher", scope: "studies:create" }),
    async (c) => {
      const body = await parseJson(c, z.preprocess(withFormatSettings, RecipeSchema));
      const researcher = c.get("researcher");
      // Deploying it at once: as deploying (a key with studies:deploy); never an assistant, as a
      // new study's AI policy doesn't let AI deploy (its admin allows that in the study's settings)
      if (body.deploy && researcher.via === "mcp")
        throw new HttpError(
          403,
          "An AI assistant can't deploy a new study: its admins allow that",
          "insufficient_scope",
        );
      if (body.deploy) checkScope(researcher, "studies:deploy");
      const options = await owner(c);
      const { study } = await db.transaction((tx) => createStudyFromRecipe(tx, body, options));
      await addToKeyStudies(db, researcher, study.id);
      noteChange(c, "study_created", { recipe: true }, study.id);
      return c.json(toStudyResponse(study, await deployedJoin(db, study.id)), 201);
    },
  );

  return app;
}
