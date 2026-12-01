import type { CoderProgress } from "@annotinder/contracts";
import type { CoderNames } from "../../../admin/coderNames";

/** How a session's coder is named in the UI: their name, email address, participant id or pseudonym. */
export const coderName = (c: CoderProgress, names: CoderNames) => names.label(c.coder);
