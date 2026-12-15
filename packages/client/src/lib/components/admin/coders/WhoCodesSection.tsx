import { useState } from "react";
import type { ParticipantParam, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KIND_LABELS } from "../../../admin/studyKind";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";
import { ParticipantParamChoice } from "./ParticipantParamFields";

/**
 * Who the coders are, in Settings (contracts studyKind.ts): a team or a
 * crowd, fixed when the study was made; the most coders; and a crowd's
 * participant id. Saving applies them at once.
 */
export function WhoCodesSection({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return <WhoCodesForm key={study.id} client={client} study={study} />;
}

function WhoCodesForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const update = useUpdateStudyMutation(client);
  const [maxCoders, setMaxCoders] = useState(study.maxCoders);
  const [param, setParam] = useState<ParticipantParam | null>(study.participantParam);
  const crowd = study.kind === "crowd";
  const dirty =
    maxCoders !== study.maxCoders || (crowd && canonicalJson(param) !== canonicalJson(study.participantParam));
  const save = () =>
    update.mutate({
      id: study.id,
      body: { name: study.name, maxCoders, ...(crowd ? { participantParam: param } : {}) },
    });
  return (
    <section data-guide="who-codes" className="flex flex-col gap-3 text-sm">
      <p>
        <span className="font-medium">Coders: {KIND_LABELS[study.kind].label.toLowerCase()}.</span>{" "}
        <span className="text-muted-foreground">
          {KIND_LABELS[study.kind].text} This is fixed when the study is made: to change it, copy the study in the
          studies list.
        </span>
      </p>
      {crowd && <ParticipantParamChoice param={param} onChange={setParam} />}
      <MaxCodersField crowd={crowd} value={maxCoders} onChange={setMaxCoders} />
      {update.isError && <p className="text-xs text-destructive">{update.error.message}</p>}
      <div>
        <Button size="sm" disabled={!dirty || update.isPending} onClick={save}>
          Save
        </Button>
      </div>
    </section>
  );
}

/** The most coders: of a team, coders who sign in; of a crowd, coders (then the link says the study is full). */
function MaxCodersField({
  crowd,
  value,
  onChange,
}: {
  crowd: boolean;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs">
      At most
      <Input
        type="number"
        min={1}
        aria-label="Most coders"
        className="h-8 w-24 text-xs"
        placeholder="no limit"
        value={value ?? ""}
        onChange={(e) => onChange(Number(e.target.value) > 0 ? Number(e.target.value) : null)}
      />
      {crowd ? "coders" : "coders who sign in"}
      <HelpButton label="About the most coders">
        {crowd
          ? "The study takes at most this many coders (the sample size); then the link says the study is full."
          : "You can add at most this many coders."}
      </HelpButton>
    </label>
  );
}
