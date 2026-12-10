import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";

/**
 * On a Units page without units: the study can say it has none (a survey),
 * so its Design and Coders pages don't wait for an upload; and say so
 * again the other way.
 */
export function NoUnitsChoice({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  const update = useUpdateStudyMutation(client);
  if (!study) return null;
  const set = (noUnits: boolean) => update.mutate({ id: study.id, body: { name: study.name, noUnits } });
  return study.noUnits ? (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      This study has no units.
      <Button variant="link" className="h-auto p-0 text-xs" disabled={update.isPending} onClick={() => set(false)}>
        It has units after all
      </Button>
    </p>
  ) : (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      No units yet: upload a CSV to start. Its columns become the units&apos; fields.
      <Button variant="outline" size="sm" className="h-7" disabled={update.isPending} onClick={() => set(true)}>
        This study has no units
      </Button>
    </p>
  );
}
