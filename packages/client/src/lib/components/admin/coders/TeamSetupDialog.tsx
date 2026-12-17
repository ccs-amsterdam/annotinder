import { useState } from "react";
import {
  DistributionSchema,
  distributionDivide,
  MAX_OWN_CODERS_PER_UNIT,
  ownCodersPerUnit,
  STUDY_KIND_MODES,
  type Distribution,
  type DistributionMode,
  type DistributionResponse,
  type Divide,
  type SelfSignUp,
  type StudyResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { distributionWithMode, WAY_LABELS } from "../../../admin/studyKind";
import { useDistributionMutation } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Input } from "@/components/ui/input";
import { Answer, Question } from "./RadioQuestion";
import { DividedNumbers, SetupDialog, SetupQuestion } from "./SetupDialog";
import { useSaveStudy } from "./useSaveStudy";
import { JoinQuestion, MaxCodersField } from "./JoinFields";

/** What switching a set-up team's way does (the server keeps each coder only the units they coded). */
const SWITCH: Partial<Record<DistributionMode, string>> = {
  divided:
    "The units coders were assigned and haven't coded go back: units are divided while coders code. Switching back means assigning them again.",
  own: "Units a coder coded stay theirs. The other units are unassigned until you assign them.",
};

/**
 * A team's setup: who can join (self sign-up) and the most coders, saved
 * at once; how units are assigned to coders ("I assign them", with the
 * max coders per unit, or "Automatically divide units", with its
 * numbers), saved into the draft distribution (deploying applies it).
 */
export function TeamSetupDialog({
  client,
  study,
  data,
  onClose,
}: {
  client: ResearcherApi;
  study: StudyResponse;
  data: DistributionResponse;
  onClose: () => void;
}) {
  const saveDistribution = useDistributionMutation(client);
  const saveStudy = useSaveStudy(client, study);
  const [join, setJoin] = useState<SelfSignUp | null | undefined>(data.setUp ? study.selfSignUp : undefined);
  const [maxCoders, setMaxCoders] = useState(study.maxCoders);
  const [mode, setMode] = useState<DistributionMode | null>(data.setUp ? data.draft.mode : null);
  const [perUnit, setPerUnit] = useState(String(ownCodersPerUnit(distributionWithMode("own", data))));
  const [divide, setDivide] = useState<Divide>(distributionDivide(distributionWithMode("divided", data))!);
  const distribution = teamDistribution(mode, perUnit, divide);
  const save = async () => {
    await saveStudy({ selfSignUp: join ?? null, maxCoders });
    await saveDistribution.mutateAsync({ distribution: distribution! });
  };
  return (
    <SetupDialog ready={distribution !== null && join !== undefined} onSave={save} onClose={onClose}>
      <JoinQuestion value={join} onChange={setJoin} />
      <MaxCodersField crowd={false} value={maxCoders} onChange={setMaxCoders} />
      <SetupQuestion
        more={
          mode === "own" ? (
            <CodersPerUnit value={perUnit} onChange={setPerUnit} />
          ) : mode === "divided" ? (
            <DividedNumbers client={client} divide={divide} onChange={setDivide} />
          ) : null
        }
      >
        <Question
          title="How are units assigned to coders?"
          help={<HelpButton topic="coders-and-progress" label="Help: how units are assigned" />}
        >
          {STUDY_KIND_MODES.team.map((m) => (
            <Answer key={m} name="way" checked={mode === m} onChoose={() => setMode(m)}>
              {WAY_LABELS.team[m]}
            </Answer>
          ))}
        </Question>
        {data.setUp && mode && mode !== data.draft.mode && (
          <p className="text-xs text-muted-foreground">{SWITCH[mode]}</p>
        )}
      </SetupQuestion>
    </SetupDialog>
  );
}

/** The distribution the answers make; null until they are complete and valid. */
function teamDistribution(mode: DistributionMode | null, perUnit: string, divide: Divide): Distribution | null {
  if (mode === "own") {
    const n = Number(perUnit);
    return Number.isInteger(n) && n >= 1 && n <= MAX_OWN_CODERS_PER_UNIT ? { mode, codersPerUnit: n } : null;
  }
  if (mode === "divided") return DistributionSchema.safeParse({ mode, divide }).data ?? null;
  return null;
}

/** "I assign them": the most coders a unit is assigned to, when distributing or adding units. */
function CodersPerUnit({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs">
      Max coders per unit
      <Input
        type="number"
        min={1}
        max={MAX_OWN_CODERS_PER_UNIT}
        aria-label="Max coders per unit"
        className="h-8 w-20 text-xs"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <HelpButton label="Help: max coders per unit">
        No unit gets more coders than this, when distributing or adding units.
      </HelpButton>
    </label>
  );
}
