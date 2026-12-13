import { useState, type FormEvent, type ReactNode } from "react";
import {
  DistributionSchema,
  ownUnitsProblem,
  type DistributionMode,
  type Join,
  type StudyResponse,
} from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import { useCreateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DivideEditor, type DivideDraft } from "../coders/DivideEditor";
import { MODES } from "../coders/distributionText";

const JOINS: { label: string; text: string; join: Join }[] = [
  {
    label: "Sign in by email",
    text: "You add coders by email address. They find the study on their Code page.",
    join: { signIn: true },
  },
  {
    label: "By a link, without signing in",
    text: "Anyone with the link takes part, under a random id.",
    join: { signIn: false },
  },
];

/**
 * A new, empty study: its name, how coders join and how they get units
 * (one way for every coder). Settings changes both later, and refines them.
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
  const [divide, setDivide] = useState<DivideDraft>({ codersPerUnit: { min: 1 } });
  const noSets = ownUnitsProblem(join);
  const distribution = DistributionSchema.safeParse(mode === "divided" ? { mode, divide } : { mode });
  const ready = name.trim() !== "" && join !== null && distribution.success && !(mode === "own" && noSets);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !distribution.success) return;
    createStudy.mutate(
      { name: name.trim(), archived: false, join, distribution: distribution.data },
      { onSuccess: onCreated },
    );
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
                key={j.label}
                name="create-join"
                label={j.label}
                text={j.text}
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
              <div className="pl-6">
                <DivideEditor divide={divide} candidates={[]} units={undefined} onChange={setDivide} />
              </div>
            )}
          </Question>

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
