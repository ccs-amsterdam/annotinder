import { createContext, useContext } from "react";
import type { Invite } from "@annotinder/contracts";

/**
 * Who codes in the study whose design is edited, and how they get in
 * (contracts `studyInvite`: the study's coder kind and crowd settings, set
 * on the Coders page). Null: not chosen yet, or outside a design editor.
 */
export const StudyInviteContext = createContext<Invite | null>(null);

export const useStudyInvite = (): Invite | null => useContext(StudyInviteContext);
