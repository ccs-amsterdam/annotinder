import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import {
  DesignItemsSchema,
  RecipeSchema,
  designItems,
  VariableValueSchema,
  validateAnswer,
  validateDesignItems,
  type AnyVariableType,
  type ExampleSummary,
  type TopLevelItem,
  type VariableValue,
} from "@annotinder/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./db/index.js";
import { annotationValues, coderSessions, units, unitVersions } from "./db/schema/index.js";
import { collectCoderVariables, collectLoops, type LoopInfo } from "./runtime/designItems.js";
import { putCoderValues } from "./shared/coders.js";
import { HttpError } from "./shared/http.js";
import type { StudyRow } from "./shared/studies.js";
import { createStudyFromRecipe, type MadeStudy } from "./shared/recipes.js";
import { insertCoders, type StudyCoder } from "./shared/studyCoders.js";
import { newCoderDistribution } from "./shared/distribution.js";

// Example studies (docs/examples.md): recipes (shared/recipes.ts) that
// ship with AnnoTinder, as files in `examples/<id>.json`, with a deployed
// design and sometimes example answers. Making a study from one gives an
// ordinary study, to try and adapt.

const EXAMPLES_DIR = new URL("../examples/", import.meta.url);

/**
 * An answer in an example file, short: a value (`"positive"`, `3`), a list
 * of values (several answers), item -> value (a scale), `{ spans }`, or a
 * full `VariableValue` (with `done`).
 */
const ShortAnswerSchema = z.union([
  z.string(),
  z.number(),
  z.array(z.union([z.string(), z.number()])),
  z.record(z.string(), z.unknown()),
]);
type ShortAnswer = z.infer<typeof ShortAnswerSchema>;

const ExampleFileSchema = RecipeSchema.extend({
  category: z.string(),
  title: z.string(),
  description: z.string(),
  tryThis: z.array(z.string()),
  /** Example answers: who answered (a coder the example adds, or a new coder who joined by the link) and what, outside loops and per unit. */
  answers: z
    .array(
      z.object({
        variables: z.record(z.string(), ShortAnswerSchema).default({}),
        units: z.record(z.string(), z.record(z.string(), ShortAnswerSchema)).default({}),
        /** The coder's `$session` values; `coder` is the email address of a coder the example adds. */
        session: z.record(z.string(), z.string()).default({}),
      }),
    )
    .default([]),
}).refine((e) => e.deploy, "An example deploys its design");
type ExampleFile = z.infer<typeof ExampleFileSchema>;

let catalogue: Map<string, ExampleFile> | null = null;

/** The examples, by id (read once). */
function examples(): Map<string, ExampleFile> {
  if (!catalogue) {
    catalogue = new Map();
    for (const file of readdirSync(EXAMPLES_DIR)
      .filter((f) => f.endsWith(".json"))
      .sort()) {
      const parsed = ExampleFileSchema.safeParse(JSON.parse(readFileSync(new URL(file, EXAMPLES_DIR), "utf8")));
      if (!parsed.success) throw new Error(`examples/${file}: ${parsed.error.message}`);
      catalogue.set(file.replace(/\.json$/, ""), parsed.data);
    }
  }
  return catalogue;
}

/** The catalogue (`GET /examples`). */
export function listExamples(): ExampleSummary[] {
  return [...examples()].map(([id, e]) => ({
    id,
    category: e.category,
    title: e.title,
    description: e.description,
    tryThis: e.tryThis,
  }));
}

/** An answer as stored, from its short form in an example file. */
function answerValue(short: ShortAnswer): VariableValue {
  if (Array.isArray(short)) return { done: true, skip: false, values: short.map((value) => ({ value })) };
  if (typeof short !== "object") return { done: true, skip: false, values: [{ value: short }] };
  if ("done" in short) return VariableValueSchema.parse(short);
  if ("spans" in short) return VariableValueSchema.parse({ done: true, skip: false, ...short });
  // item -> value: a scale
  return {
    done: true,
    skip: false,
    values: Object.entries(short).map(([item, value]) => ({ item, value: value as string | number })),
  };
}

export interface FromExampleOptions {
  name?: string;
  /** The researcher who owns the study (null: none, e.g. the development demo). */
  ownerId: number | null;
  /** The owner becomes the study's ADMIN (false: no user roles, development headers). */
  ownerIsAdmin: boolean;
  /** A fixed link secret (the development demo's `demo-secret`); random otherwise. */
  secret?: string;
  /** A fixed public id (the development demo's); random otherwise. */
  publicId?: string;
}

/** An example's design items without its Study entry, checked with it and how coders join (an error names the file). */
function checkedExampleItems(id: string, example: ExampleFile): TopLevelItem[] {
  const withSession = DesignItemsSchema.parse(designItems(example.design)) as TopLevelItem[];
  const issues = validateDesignItems(withSession, example.join ?? null);
  if (issues.length > 0) throw new Error(`examples/${id}.json: ${issues.map((i) => i.message).join("; ")}`);
  return withSession.filter((item) => item.type !== "session");
}

/**
 * Makes a study from an example (its recipe), with its example answers, in
 * one transaction: within the owner's limits on units (the caller checks
 * the number of studies).
 */
export async function createStudyFromExample(db: Db, id: string, options: FromExampleOptions): Promise<StudyRow> {
  const example = examples().get(id);
  if (!example) throw new HttpError(404, `No example '${id}'`);
  const items = checkedExampleItems(id, example);

  return db.transaction(async (tx) => {
    const made = await createStudyFromRecipe(
      tx,
      { ...example, name: options.name ?? example.name },
      {
        ownerId: options.ownerId,
        ownerIsAdmin: options.ownerIsAdmin,
        origin: id,
        secret: options.secret,
        publicId: options.publicId,
      },
    );
    const loops = collectLoops(items, null);
    const study: ExampleStudy = {
      tx,
      id,
      example,
      made,
      coderTypes: collectCoderVariables(items),
      loops,
      unitTypes: new Map<string, AnyVariableType>(loops.flatMap((loop) => [...loop.variables])),
    };
    // The example coders worked over the past days, as real ones would: each starts on another day
    // and codes a few units a day (`exampleTime`), so the overview's activity looks like a study's
    const started = Date.now();
    for (const [i, coder] of example.answers.entries()) {
      const at = (unit: number) => exampleTime(started, i, example.answers.length, unit);
      const sessionId = await insertExampleSession(study, coder, at);
      await insertCoderAnswers(study, sessionId, coder, at);
      await insertUnitAnswers(study, sessionId, i, coder, at);
    }
    return made.study;
  });
}

/** A study being made from an example: what adding its example answers needs. */
interface ExampleStudy {
  tx: Db;
  /** The example's id. */
  id: string;
  example: ExampleFile;
  made: MadeStudy;
  /** The questions outside loops, and those in loops (per unit), by name. */
  coderTypes: Map<string, AnyVariableType>;
  loops: LoopInfo[];
  unitTypes: Map<string, AnyVariableType>;
}

/** An example coder's answers. */
type ExampleCoder = ExampleFile["answers"][number];

/** When an example coder gave their `unit`th answer (`exampleTime`). */
type AnswerTime = (unit: number) => Date;

/** Checks an example answer against its question (an error names the file). */
function checkAnswer(id: string, name: string, type: AnyVariableType | undefined, value: VariableValue): void {
  if (!type) throw new Error(`examples/${id}.json: no question '${name}'`);
  const errors = validateAnswer(name, type, value);
  if (errors.length > 0) throw new Error(`examples/${id}.json: ${errors.join("; ")}`);
}

/**
 * Adds an example coder's session, complete, through the first link: a
 * coder named in the session values (one the example adds) answers as that
 * coder; anyone else is a new coder who joined by the link. Returns the
 * session's id.
 */
async function insertExampleSession(
  { tx, id, example, made }: ExampleStudy,
  coder: ExampleCoder,
  at: AnswerTime,
): Promise<number> {
  const unitCount = Object.keys(coder.units).length;
  const linkId = made.firstLink;
  if (linkId === null) throw new Error(`examples/${id}.json: example coders need a deployed study (deploy)`);
  const named = coder.session.coder;
  if (!named && example.join?.signIn !== false)
    throw new Error(`examples/${id}.json: where coders sign in, example answers name their coder`);
  const exampleCoder = named
    ? made.coderIds.get(named.toLowerCase())
    : (
        (await insertCoders(tx, made.study.id, [
          { joinedBy: "public", distribution: await newCoderDistribution(tx, made.study.id) },
        ])) as [StudyCoder]
      )[0].coder;
  if (!exampleCoder) throw new Error(`examples/${id}.json: no coder ${named}`);
  const [session] = await tx
    .insert(coderSessions)
    .values({
      studyId: made.study.id,
      coder: exampleCoder,
      linkId,
      session: { ...coder.session, coder: exampleCoder },
      created: at(0),
      ended: { outcome: "complete", at: at(unitCount) },
      firstCompleted: at(unitCount),
    })
    .returning({ id: coderSessions.id });
  return session!.id;
}

/** Adds an example coder's answers outside loops; random conditions as values the server assigned. */
async function insertCoderAnswers(
  { tx, id, made, coderTypes }: ExampleStudy,
  sessionId: number,
  coder: ExampleCoder,
  at: AnswerTime,
): Promise<void> {
  const { study, designVersionId } = made;
  const values = Object.fromEntries(Object.entries(coder.variables).map(([name, short]) => [name, answerValue(short)]));
  for (const [name, value] of Object.entries(values))
    checkAnswer(id, name, coderTypes.get(name) as AnyVariableType | undefined, value);
  // Random conditions are drawn by the server: stored as assigned values
  const isRandom = (name: string) => coderTypes.get(name)?.type === "experiment";
  const assigned = Object.fromEntries(Object.entries(values).filter(([name]) => isRandom(name)));
  const answered = Object.fromEntries(Object.entries(values).filter(([name]) => !isRandom(name)));
  await putCoderValues(tx, study.id, { sessionId, values: assigned, assigned: true, designVersionId });
  const conditionSources = Object.fromEntries(Object.keys(assigned).map((name) => [name, "drawn" as const]));
  await tx.update(coderSessions).set({ conditionSources }).where(eq(coderSessions.id, sessionId));
  await putCoderValues(tx, study.id, { sessionId, values: answered, designVersionId });
  await tx
    .update(annotationValues)
    .set({ created: at(0), updated: at(0) })
    .where(and(eq(annotationValues.sessionId, sessionId), isNull(annotationValues.unitId)));
}

/**
 * Adds example coder `i`'s answers to units, each finishing a loop, to the
 * unit's deployed version (as coders' answers point to theirs), and marks
 * the units coded.
 */
async function insertUnitAnswers(
  { tx, id, made, loops, unitTypes }: ExampleStudy,
  sessionId: number,
  i: number,
  coder: ExampleCoder,
  at: AnswerTime,
): Promise<void> {
  for (const [n, [externalId, answers]] of Object.entries(coder.units).entries()) {
    // A finished unit: every question of a loop answered (`skip` for hidden ones)
    if (!loops.some((loop) => [...loop.variables.keys()].every((name) => name in answers))) {
      throw new Error(`examples/${id}.json: example coder ${i + 1}'s answers to ${externalId} don't finish a loop`);
    }
    const uid = made.unitIds.get(externalId);
    if (uid === undefined) throw new Error(`examples/${id}.json: no unit '${externalId}'`);
    const [version] = await tx
      .select({ id: unitVersions.id })
      .from(unitVersions)
      .where(and(eq(unitVersions.unitId, uid), isNull(unitVersions.toDeploy)));
    const now = at(n + 1);
    for (const [name, short] of Object.entries(answers)) {
      const value = answerValue(short);
      checkAnswer(id, name, unitTypes.get(name), value);
      await tx.insert(annotationValues).values({
        studyId: made.study.id,
        unitId: uid,
        sessionId,
        variable: name,
        value,
        designVersionId: made.designVersionId,
        unitVersionId: version!.id,
        created: now,
        updated: now,
      });
    }
    await tx.update(units).set({ coded: true }).where(eq(units.id, uid));
  }
}

/**
 * When example coder `coder` (of `coders`) gave their `unit`th answer (0:
 * the questions before the units): coders start on different days over the
 * past two weeks, the last a few days ago, and code three units a day, a
 * few minutes apart. Never in the future.
 */
function exampleTime(now: number, coder: number, coders: number, unit: number): Date {
  const day = 24 * 60 * 60 * 1000;
  const startDay = 13 - Math.round((coder * 10) / Math.max(1, coders - 1));
  const start = now - startDay * day + ((coder * 3) % 8) * 60 * 60 * 1000;
  const at = start + Math.floor(unit / 3) * day + (unit % 3) * 7 * 60 * 1000;
  return new Date(Math.min(at, now - 60 * 1000));
}
