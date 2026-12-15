import { STUDY_KIND_MODES, type StudyKind } from "@annotinder/contracts";
import { KIND_LABELS } from "../../../admin/studyKind";

/** Who a new study's coders are: a team or a crowd, as radio buttons; it can't change later. */
export function KindChoice({ kind, onChoose }: { kind: StudyKind | null; onChoose: (kind: StudyKind) => void }) {
  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="mb-1 font-medium">Who the coders are</legend>
      {(Object.keys(STUDY_KIND_MODES) as StudyKind[]).map((k) => (
        <label key={k} className="flex items-start gap-2">
          <input type="radio" name="study-kind" className="mt-1" checked={kind === k} onChange={() => onChoose(k)} />
          <span>
            <span className="font-medium">{KIND_LABELS[k].label}</span>
            <span className="block text-xs text-muted-foreground">{KIND_LABELS[k].text}</span>
          </span>
        </label>
      ))}
      <p className="text-xs text-muted-foreground">
        This can&apos;t change later: to change it, copy the study (in the studies list).
      </p>
    </fieldset>
  );
}
