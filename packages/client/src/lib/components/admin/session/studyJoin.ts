import { createContext, useContext } from "react";
import type { Join } from "@annotinder/contracts";

/**
 * How coders join the study whose design is edited (contracts join.ts: the
 * study's draft setting, from the Coders page). Null: not chosen yet, or
 * outside a design editor.
 */
export const StudyJoinContext = createContext<Join | null>(null);

export const useStudyJoin = (): Join | null => useContext(StudyJoinContext);
