import { useState, type FormEvent } from "react";
import { DEFAULT_STUDY_SECURITY, type StudyKind, type StudyResponse } from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import { useCopyStudyMutation, useCreateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExtraSecurityCheckbox } from "../StudySecurityFields";
import { KindChoice } from "./KindChoice";

/** What a copy takes of the study it copies (`StudyCopy`): its latest design, its units, or both. */
export interface CopyOf {
  studyId: number;
  design: boolean;
  units: boolean;
}

/**
 * A new study: its name, who its coders are (a team or a crowd, fixed for
 * good) and whether its sensitive actions need extra security. A new study
 * starts with its kind's first way of getting units (the Coders page
 * changes it). With `copy`, the study is a copy of another one's design
 * and/or units (`POST /study/:id/copy`), with the default security.
 */
export function CreateStudyDialog({
  client,
  copy,
  onClose,
  onCreated,
}: {
  client: ResearcherApi;
  copy?: CopyOf;
  onClose: () => void;
  onCreated: (study: StudyResponse) => void;
}) {
  const createStudy = useCreateStudyMutation(client);
  const copyStudy = useCopyStudyMutation(client);
  const pending = createStudy.isPending || copyStudy.isPending;
  const error = createStudy.error ?? copyStudy.error;
  const [name, setName] = useState("");
  const [kind, setKind] = useState<StudyKind | null>(null);
  const [security, setSecurity] = useState(DEFAULT_STUDY_SECURITY);
  const ready = name.trim() !== "" && kind !== null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (copy) {
      const { studyId, ...what } = copy;
      copyStudy.mutate({ id: studyId, body: { name: name.trim(), kind, ...what } }, { onSuccess: onCreated });
    } else createStudy.mutate({ name: name.trim(), archived: false, kind, security }, { onSuccess: onCreated });
  };

  return (
    <div className="fixed inset-0 z-50 flex animate-in items-center justify-center bg-black/50 p-4 backdrop-blur-sm fade-in">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-semibold text-foreground">{copy ? "Copy of the study" : "New study"}</h2>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-5 text-sm">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Name
            <Input
              autoFocus
              placeholder="e.g. Sentiment Analysis Phase 1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>

          <KindChoice kind={kind} onChoose={setKind} />

          {!copy && <ExtraSecurityCheckbox security={security} onChange={setSecurity} />}

          {error && <p className="text-xs text-destructive">{errorText(error)}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !ready}>
              {pending ? "Creating..." : copy ? "Copy study" : "Create study"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
