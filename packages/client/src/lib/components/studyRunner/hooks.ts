import { useEffect, useMemo, useRef, useState } from "react";
import type { DisplayEntry } from "@annotinder/contracts";
import type { CoderApi } from "../../api/httpCoderApi";
import { useCoderSettings } from "../../context/coderSettings";
import { loginAvailable } from "../../session/coderSession";
import { useDisplayLog } from "../../display/hooks";
import type { StudyManagerNavigation, StudyManagerSnapshot } from "../../studyManager/types";
import type { StudyManager } from "../../studyManager/StudyManager";

/** Whether this server offers a login; null until known. */
export function useLoginAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    void loginAvailable().then(setAvailable);
  }, []);
  return available;
}

export type NavDirection = "next" | "previous";

/** A number that grows as the coder moves forward (step, unit, question), to tell forward from back. */
export function positionOf(nav: StudyManagerNavigation): number {
  const phaseIdx = nav.currentPhaseIndex;
  const phase = nav.phases[phaseIdx];
  if (!phase) return 0;
  if (phase.type === "unit_loop") {
    const unitIdx = nav.currentUnitIndex ?? 0;
    const qIdx = phase.questions?.findIndex((q) => q.isCurrent) ?? 0;
    return phaseIdx * 1_000_000 + unitIdx * 100 + (qIdx >= 0 ? qIdx : 0);
  }
  return phaseIdx * 1_000_000;
}

/**
 * Which way the coder last moved, for the slide animations. Set at once by
 * the screen's own buttons and keys; any other move (a jump in the menu) is
 * told from the change in position.
 */
export function useNavDirection(navigation: StudyManagerNavigation): [NavDirection, (d: NavDirection) => void] {
  const [direction, setDirection] = useState<NavDirection>("next");
  const position = useMemo(() => positionOf(navigation), [navigation]);
  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (previous.current !== null && position !== previous.current) {
      setDirection(position < previous.current ? "previous" : "next");
    }
    previous.current = position;
  }, [position]);
  return [direction, setDirection];
}

/** Where the coder is ("2"; "4.1": the 1st question of the loop that is the 4th step), for a question's animation key. */
export function positionLabel(snapshot: StudyManagerSnapshot): string | null {
  if (!snapshot.currentItem) return null;
  const { currentPhaseIndex, phases } = snapshot.navigation;
  const phase = phases[currentPhaseIndex];
  if (!phase) return null;
  const step = currentPhaseIndex + 1;
  if (phase.type !== "unit_loop") return `${step}`;
  const question = phase.questions?.findIndex((q) => q.isCurrent) ?? -1;
  return `${step}.${question >= 0 ? question + 1 : 1}`;
}

/** While answers are still being saved, leaving the page asks first. */
export function useLeaveWarning(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
}

/** The study's public title names the browser tab. */
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}

/** Whether to flash "Correct" now: briefly, each time another practice question was answered right. */
export function usePracticeFlash(practiceRight: number): boolean {
  const [seen, setSeen] = useState(0);
  const flash = practiceRight > seen;
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setSeen(practiceRight), 900);
    return () => window.clearTimeout(timer);
  }, [flash, practiceRight]);
  return flash;
}

/** The study's theme: the coder's choice (`coder`), or one for everyone. */
type StudyTheme = "coder" | "light" | "dark";

/**
 * How the coding screen looks (docs/client.md §4 "Display"): a study's
 * fixed theme overrides the coder's choice. Once the session is loaded, the
 * display is recorded with it: the keys, and the theme where the coder
 * chooses it.
 */
export function useCodingDisplay(snapshot: StudyManagerSnapshot, coderApi: CoderApi): void {
  const theme: StudyTheme = snapshot.display.theme ?? "coder";
  const { lockTheme, keyMapping, theme: shownTheme } = useCoderSettings();
  useEffect(() => {
    lockTheme(theme === "coder" ? null : theme);
    return () => lockTheme(null);
  }, [theme, lockTheme]);
  // Not while closed: a blocked coder's display isn't taken
  const loaded = snapshot.phase !== "loading" && snapshot.phase !== "error" && snapshot.phase !== "closed";
  useDisplayLog(
    coderApi.postDisplay ? (entry) => coderApi.postDisplay!(entry) : undefined,
    loaded ? displayEntry(theme, keyMapping, shownTheme) : null,
  );
}

/** The display to record: the keys, and the theme where the coder chooses it. */
export function displayEntry(theme: StudyTheme, keyMapping: string, shownTheme: "light" | "dark"): DisplayEntry {
  return { keys: keyMapping, ...(theme === "coder" ? { theme: shownTheme } : {}) };
}

/** How often the end screen asks whether the coder got new units. */
const NEW_UNITS_CHECK_MS = 3 * 60 * 1000;

/**
 * While the end screen shows without live updates (`active`; the stream is
 * closed or refused, useLiveUpdates.ts), asks every few minutes whether the
 * coder got new units (`StudyManager.checkForNewUnits`): a coder who stays
 * there sees them without reloading.
 */
export function useNewUnitsCheck(manager: StudyManager, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void manager.checkForNewUnits(), NEW_UNITS_CHECK_MS);
    return () => window.clearInterval(timer);
  }, [manager, active]);
}
