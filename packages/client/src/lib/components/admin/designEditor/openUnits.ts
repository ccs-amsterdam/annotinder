import { createContext, useContext } from "react";

/** Goes to the Units page (DesignEditor's `onOpenUnits`); absent: no way there (the guide's sample). */
export const OpenUnitsContext = createContext<(() => void) | undefined>(undefined);

export const useOpenUnits = () => useContext(OpenUnitsContext);
