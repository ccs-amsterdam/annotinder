import { useMemo } from "react";
import type { UnitResponse } from "@annotinder/contracts";
import { useSelection } from "../../lists/useSelection";
import type { UnitRef } from "./UnitActions";

export type UnitSelection = ReturnType<typeof useSelection>;

/** The units selected in the units table (the page shown: `units`), also those on other pages. */
export function useUnitSelection(units: readonly UnitResponse[], allUnits: readonly UnitRef[]): UnitSelection {
  const shownIds = useMemo(() => units.map((u) => String(u.id)), [units]);
  const allIds = useMemo(() => allUnits.map((u) => String(u.id)), [allUnits]);
  return useSelection(shownIds, { kept: allIds });
}
