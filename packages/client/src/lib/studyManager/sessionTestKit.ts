import type { CoderTopLevelItem, InLoopItem, TopLevelQuestionItem, VariableValue } from "@annotinder/contracts";
import { itemName } from "@annotinder/contracts";
import { beforeEach, expect } from "vitest";
import { StudyManager } from "./StudyManager";
import type { FakeCoderServer, FakeUnit } from "./fakeCoderServer";

// Helpers for tests of a coding session (StudyManager) against the
// in-memory server (fakeCoderServer).

export const confirm = (name: string): TopLevelQuestionItem => ({
  name,
  type: "question",
  variable: { type: "confirm", question: name },
});
export const pickQ = (name: string, options = ["A", "B"]): InLoopItem => ({
  name,
  type: "question",
  variable: { type: "nominal", question: name, options: options.map((value) => ({ value })) },
});
export const loop = (label: string, children: InLoopItem[], id = "loop_1"): CoderTopLevelItem =>
  ({
    label,
    type: "unit_loop",
    id,
    children: [{ type: "layout", template: "" }, ...children],
  }) as CoderTopLevelItem;
export const units = (...ids: number[]): FakeUnit[] => ids.map((id) => ({ id }));

export const yes = { done: true } as unknown as VariableValue;
export const pick = (value: string) => ({ done: true, values: [{ value }] }) as unknown as VariableValue;
export const picked = (v: VariableValue | undefined) =>
  (v as { values?: { value: unknown }[] } | undefined)?.values?.[0]?.value;

/** Where the coder is: `q:<name>` (coder-level), `<unitId>:<name>` (in a unit), `finished` or the phase. */
export function where(m: StudyManager): string {
  const s = m.getSnapshot();
  if (s.phase === "finished") return "finished";
  if (s.phase === "error") return `error:${s.error}`;
  if (s.phase === "unit_variable") return `${s.currentUnit!.id}:${itemName(s.currentItem!)}`;
  if (s.phase === "user_variable") return `q:${itemName(s.currentItem!)}`;
  return s.phase;
}

/** The answer on screen now. */
export function shown(m: StudyManager): unknown {
  const s = m.getSnapshot();
  const name = itemName(s.currentItem!) ?? "";
  return picked(s.phase === "unit_variable" ? s.currentUnitVariables?.[name] : s.userVariableValues[name]);
}

/** Lets saves running in the background finish (as before a reload). */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function started(server: FakeCoderServer): Promise<StudyManager> {
  await settle();
  const m = new StudyManager(server, { retryMs: () => 0 });
  await m.start();
  return m;
}

/** Waits until a reload in the background (a new design version) is done. */
export async function idle(m: StudyManager): Promise<void> {
  for (let i = 0; i < 50 && m.getSnapshot().phase === "loading"; i++) await settle();
  await settle();
}

/** Answers every question until the coder is at `stop` (or finished): units' questions with "A". */
export async function answerUntil(m: StudyManager, stop: string): Promise<void> {
  for (let i = 0; i < 100 && where(m) !== stop && where(m) !== "finished"; i++) {
    await m.answer(m.getSnapshot().phase === "unit_variable" ? pick("A") : yes);
  }
  expect(where(m)).toBe(stop);
}

/** The intro, a loop with two questions per unit (units 1-3), and an outro. */
export const basic = () => [confirm("intro"), loop("Coding", [pickQ("q1"), pickQ("q2")]), confirm("outro")];

/** The browser's draft of a unit (localStorage; tests run without a browser), emptied before each test. */
export function withDraftStorage(): void {
  const storage = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
    clear: () => storage.clear(),
    key: (i: number) => [...storage.keys()][i] ?? null,
    get length() {
      return storage.size;
    },
  } as Storage;
  beforeEach(() => storage.clear());
}
