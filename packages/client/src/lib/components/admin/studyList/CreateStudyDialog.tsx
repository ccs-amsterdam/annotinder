import { useState, type FormEvent, type ReactNode } from "react";
import {
  DEFAULT_DIVIDE,
  DEFAULT_STUDY_SECURITY,
  ownUnitsProblem,
  type Distribution,
  type DistributionMode,
  type Join,
  type StudyResponse,
} from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import { useCreateStudyMutation } from "../../../admin/queries";
import { JOIN_WAYS } from "../../../admin/join";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MODES } from "../coders/distributionText";
import { ExtraSecurityCheckbox } from "../StudySecurityFields";

const JOINS: { way: (typeof JOIN_WAYS)["signIn"]; join: Join }[] = [
  { way: JOIN_WAYS.signIn, join: { signIn: true } },
  { way: JOIN_WAYS.link, join: { signIn: false } },
];

/**
 * A new, empty study: its name, how coders join and how they get units
 * (one way for every coder), and whether its sensitive actions need extra security. Settings changes both later; units that still
 * need coders start with `DEFAULT_DIVIDE`, whose numbers are on the Coders
 * page.
 */
export function CreateStudyDialog({
  client,
  onClose,
  onCreated,
}: {
  client: ResearcherApi;
  onClose: () => void;
  onCreated: (study: StudyResponse) => void;
}) {
  const createStudy = useCreateStudyMutation(client);
  const [name, setName] = useState("");
  const [join, setJoin] = useState<Join | null>(null);
  const [mode, setMode] = useState<DistributionMode>("all");
  const [security, setSecurity] = useState(DEFAULT_STUDY_SECURITY);
  const noSets = ownUnitsProblem(join);
  const distribution: Distribution = mode === "divided" ? { mode, divide: DEFAULT_DIVIDE } : { mode };
  const ready = name.trim() !== "" && join !== null && !(mode === "own" && noSets);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    createStudy.mutate({ name: name.trim(), archived: false, join, distribution, security }, { onSuccess: onCreated });
  };

  return (
    <div className="fixed inset-0 z-50 flex animate-in items-center justify-center bg-black/50 p-4 backdrop-blur-sm fade-in">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-semibold text-foreground">New study</h2>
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

          <Question
            title="How coders join"
            note="You can change this later in Settings. Coders who are in get back in the way they joined."
          >
            {JOINS.map((j) => (
              <Choice
                key={j.way.label}
                name="create-join"
                label={j.way.label}
                text={j.way.text}
                checked={join?.signIn === j.join.signIn}
                onChoose={() => setJoin(j.join)}
              />
            ))}
          </Question>

          <Question
            title="How coders get units"
            note="You can change this later in Settings. Once coders are in, they keep their way: the change then is to Mixed, where new coders can get another way."
          >
            {MODES.map((m) => (
              <Choice
                key={m.mode}
                name="create-distribution"
                label={m.label}
                text={m.text}
                problem={m.mode === "own" && join !== null ? noSets : null}
                checked={mode === m.mode}
                onChoose={() => setMode(m.mode)}
              />
            ))}
            {mode === "divided" && (
              <p className="pl-6 text-xs text-muted-foreground">
                Each unit to 1 coder to start with. Set how many coders each unit gets on the Coders page.
              </p>
            )}
          </Question>

          <ExtraSecurityCheckbox security={security} onChange={setSecurity} />

          {createStudy.error && <p className="text-xs text-destructive">{errorText(createStudy.error)}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={createStudy.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={createStudy.isPending || !ready}>
              {createStudy.isPending ? "Creating..." : "Create study"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** One of the dialog's questions: its choices, and what can change later. */
function Question({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium">{title}</legend>
      {children}
      <p className="text-xs text-muted-foreground">{note}</p>
    </fieldset>
  );
}

/** A radio button with what it means, and why it can't be chosen. */
function Choice({
  name,
  label,
  text,
  problem = null,
  checked,
  onChoose,
}: {
  name: string;
  label: string;
  text: string;
  problem?: string | null;
  checked: boolean;
  onChoose: () => void;
}) {
  return (
    <label className="flex items-start gap-2">
      <input
        type="radio"
        name={name}
        className="mt-1"
        checked={checked}
        disabled={problem !== null && !checked}
        onChange={onChoose}
      />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{text}</span>
        {problem && <span className="block text-xs text-destructive">{problem}.</span>}
      </span>
    </label>
  );
}
