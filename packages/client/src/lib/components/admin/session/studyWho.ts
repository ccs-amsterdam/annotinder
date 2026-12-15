import { createContext, useContext } from "react";
import type { StudyResponse } from "@annotinder/contracts";

/** Who a study's coders are (contracts studyKind.ts), as the design editor checks the design for it. */
export type StudyWho = Pick<StudyResponse, "kind" | "participantParam">;

/** Who the coders are of the study whose design is edited. Null: outside a design editor. */
export const StudyWhoContext = createContext<StudyWho | null>(null);

export const useStudyWho = (): StudyWho | null => useContext(StudyWhoContext);
