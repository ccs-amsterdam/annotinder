import { useMemo } from "react";
import {
  undeclaredFields,
  validateDesignItems,
  type DesignIssue,
  type DesignStudy,
  type DesignVersion,
  type TopLevelItem,
  type UnitField,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useUnitFieldsQuery } from "../../../admin/queries";
import { pathOfItem, unknownUnitFields } from "../../../design/unitFieldRefs";

/**
 * The draft's errors and warnings (`validationIssues`; `validationErrors`:
 * the errors): drafts can be saved with errors, deploying needs none. Among
 * them the unit fields the design uses but doesn't declare (`undeclared`,
 * docs/architecture.md §8.4). The design is checked for who the study's
 * coders are (`study`, null: not known; a team has no URL parameters, a crowd's participant
 * id is no URL parameter's key).
 */
export function useDraftValidation(
  client: ResearcherApi,
  version: DesignVersion | null | undefined,
  study: DesignStudy | null,
  cleanItems: TopLevelItem[],
) {
  const declared = useDeclaredFields(client, version);
  const undeclared = useMemo(() => (declared ? undeclaredFields(cleanItems, declared) : []), [cleanItems, declared]);
  const validationIssues = useMemo(() => {
    const issues: DesignIssue[] = validateDesignItems(cleanItems, study ?? undefined);
    if (undeclared.length === 0) return issues;
    return [...issues, ...undeclaredFieldIssues(cleanItems, declared ?? [], undeclared)];
  }, [cleanItems, study, declared, undeclared]);
  const validationErrors = useMemo(() => validationIssues.filter((i) => !i.warning), [validationIssues]);
  return { undeclared, validationIssues, validationErrors };
}

/**
 * The unit fields the design may use: the open version's fields, as the
 * server checks them at deploy (a new design: the study's current fields),
 * and the study's current fields too: a set column made while editing (e.g.
 * the coders') is declared on the latest version, and saving takes it along.
 */
function useDeclaredFields(client: ResearcherApi, version: DesignVersion | null | undefined) {
  const studyFields = useUnitFieldsQuery(client).data;
  return useMemo(() => {
    if (!version) return studyFields;
    const extra = (studyFields ?? []).filter((f) => !version.units.fields.some((v) => v.name === f.name));
    return [...version.units.fields, ...extra];
  }, [version, studyFields]);
}

/** An issue per undeclared unit field: at the items that use them, where they can be found; the rest (e.g. answer columns) in one issue. */
function undeclaredFieldIssues(items: TopLevelItem[], declared: UnitField[], undeclared: string[]): DesignIssue[] {
  const issues: DesignIssue[] = [];
  const located = new Set<string>();
  for (const use of unknownUnitFields(items, declared, true)) {
    if (!undeclared.includes(use.field)) continue;
    located.add(use.field);
    const message = `${use.item}: the design doesn't declare the unit field '${use.field}'. Upload units with it, or declare it on the Units page.`;
    issues.push({ path: pathOfItem(items, use.item) ?? [], message });
  }
  const rest = undeclared.filter((f) => !located.has(f));
  if (rest.length > 0) {
    issues.push({
      path: [],
      message: `Uses unit fields the design doesn't declare: ${rest.join(", ")}. Upload units with them, or declare them on the Units page.`,
    });
  }
  return issues;
}
