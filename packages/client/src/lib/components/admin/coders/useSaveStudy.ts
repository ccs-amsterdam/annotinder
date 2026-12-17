import type { StudyResponse, StudyWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useUpdateStudyMutation } from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";

/** Saves the study's settings the setup changed (none changed: nothing). */
export function useSaveStudy(client: ResearcherApi, study: StudyResponse) {
  const update = useUpdateStudyMutation(client);
  return async (fields: Omit<StudyWrite, "name">) => {
    const changed = Object.entries(fields).some(
      ([key, value]) => canonicalJson(value) !== canonicalJson(study[key as keyof StudyResponse]),
    );
    if (changed) await update.mutateAsync({ id: study.id, body: { name: study.name, ...fields } });
  };
}
