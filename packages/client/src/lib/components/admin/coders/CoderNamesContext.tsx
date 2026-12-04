import { createContext, useContext } from "react";
import { coderNames, type CoderNames } from "../../../admin/coderNames";

/** The study's coders by id, for views deep down that show coders (the Results page's). */
export const CoderNamesContext = createContext<CoderNames>(coderNames([]));

/** How researchers see a coder by id (`CoderNames.label`), from the nearest `CoderNamesContext`. */
export const useCoderLabel = (): ((id: string) => string) => useContext(CoderNamesContext).label;
