import { useState } from "react";
import type { StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { CreateStudyDialog } from "./CreateStudyDialog";

/**
 * Copying a study (`POST /study/:id/copy`): first what to copy (its latest
 * design, its units, or both), then the new study's name and who its
 * coders are (`CreateStudyDialog`). The copy has no coders, and isn't
 * deployed.
 */
export function CopyStudyDialog({
  client,
  study,
  onClose,
  onCreated,
}: {
  client: ResearcherApi;
  study: StudyResponse;
  onClose: () => void;
  onCreated: (study: StudyResponse) => void;
}) {
  const [what, setWhat] = useState({ design: true, units: true });
  const [chosen, setChosen] = useState(false);
  if (chosen)
    return (
      <CreateStudyDialog
        client={client}
        copy={{ studyId: study.id, ...what }}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
  const box = (key: keyof typeof what, label: string) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={what[key]} onChange={(e) => setWhat({ ...what, [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 flex animate-in items-center justify-center bg-black/50 p-4 backdrop-blur-sm fade-in">
      <div
        role="dialog"
        aria-label={`Copy ${study.name}`}
        className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl"
      >
        <h2 className="text-lg font-semibold text-foreground">Copy {study.name}</h2>
        <div className="mt-4 flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">
            A new study with what you copy. It gets no coders, answers or settings, and isn&apos;t deployed.
          </p>
          {box("design", "The design (its latest version)")}
          {box("units", "The units")}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!what.design && !what.units} onClick={() => setChosen(true)}>
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
