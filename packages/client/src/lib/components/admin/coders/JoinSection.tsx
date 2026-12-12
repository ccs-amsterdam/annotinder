import { useState } from "react";
import { ownUnitsProblem, type Join, type StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { joinSummary } from "../../../admin/join";
import {
  useCoderChangesQuery,
  useCodersQuery,
  useDeploymentQuery,
  useDistributionQuery,
  useStudyQuery,
  useUpdateStudyMutation,
} from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { openGuide } from "../guide/guideStore";
import { CoderChangeNote } from "./CoderChangeNote";
import { ExistingCodersDialog } from "./ExistingCodersDialog";
import { LinkFields, SignupFields } from "./JoinFields";
import { draftJoin, joinDraft, type JoinDraft } from "./joinDraft";
import { useSaveWithChoice } from "./useSaveWithChoice";

const ABOUT = { setting: "join" } as const;

/**
 * How coders join the study (contracts join.ts): signed in by email, or by
 * a link without signing in. A study setting, saved as a draft that
 * deploying applies. One line, and a dialog to change it; until it is
 * chosen, the line asks to choose (deploying needs it).
 */
export function JoinSection({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  const deployed = !!useDeploymentQuery(client).data;
  const change = useCoderChangesQuery(client).data?.join;
  const codersIn = (useCodersQuery(client).data?.coders.length ?? 0) > 0;
  const [open, setOpen] = useState(false);
  const saving = useSaveJoin(client, study ?? null, () => setOpen(false));
  if (!study) return null;
  const summary = joinSummary(study.join);
  const undeployed = canonicalJson(study.join) !== canonicalJson(study.deployedJoin);
  return (
    <section data-guide="who-codes" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium">How coders join:</span>
      <span>{summary ?? "not chosen yet"}</span>
      <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
        {summary ? "Change" : "Choose"}
      </Button>
      {summary === null && (
        <span className="text-xs text-muted-foreground">The study can be deployed once you have chosen.</span>
      )}
      {summary !== null && undeployed && deployed && (
        <span className="text-xs text-muted-foreground">Saved; deploy to apply it.</span>
      )}
      <CoderChangeNote
        change={change}
        about={ABOUT}
        onChoose={(asked) => study.join && saving.ask(study.join, asked)}
      />
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>How coders join</DialogTitle>
              <DialogDescription>
                {codersIn
                  ? "For coders who join from now on. Coders who are in get back in the way they joined."
                  : "How coders take part in the study."}
              </DialogDescription>
            </DialogHeader>
            <JoinForm
              client={client}
              saved={study.join}
              busy={saving.busy}
              error={saving.question ? null : saving.error}
              onSave={saving.save}
              onCancel={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
      {saving.question && (
        <ExistingCodersDialog
          change={saving.question}
          about={ABOUT}
          busy={saving.busy}
          error={saving.error}
          onChoose={saving.answer}
          onCancel={saving.cancel}
        />
      )}
    </section>
  );
}

/** Saves the study's draft join, with the answer about coders who are in when the server asks for one. */
function useSaveJoin(client: ResearcherApi, study: StudyResponse | null, onSaved: () => void) {
  const update = useUpdateStudyMutation(client);
  return useSaveWithChoice<Join>(async (join, answer) => {
    if (!study) return;
    await update.mutateAsync({ id: study.id, body: { name: study.name, join, ...answer } });
  }, onSaved);
}

/** The two ways of joining as radio buttons, each with its refinement while chosen. */
function JoinForm({
  client,
  saved,
  busy,
  error,
  onSave,
  onCancel,
}: {
  client: ResearcherApi;
  saved: Join | null;
  busy: boolean;
  error: string | null;
  onSave: (join: Join) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<JoinDraft>(() => joinDraft(saved));
  const { join, problem } = draftJoin(draft);
  const changed = join !== null && canonicalJson(join) !== canonicalJson(saved);
  const ownSets = useDistributionQuery(client).data?.draft.mode === "own";
  const setProblem = ownSets && join ? ownUnitsProblem(join) : null;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div role="radiogroup" aria-label="How coders join" className="flex flex-col gap-3">
        <JoinOption
          label="Sign in by email"
          text="You add coders by email address. They find the study on their Code page."
          checked={draft.signIn === true}
          onChoose={() => setDraft({ ...draft, signIn: true })}
        >
          <SignupFields signup={draft.signup} onChange={(signup) => setDraft({ ...draft, signup })} />
        </JoinOption>
        <JoinOption
          label="By a link, without signing in"
          text="Anyone with the link takes part, under a random id."
          checked={draft.signIn === false}
          onChoose={() => setDraft({ ...draft, signIn: false })}
        >
          <LinkFields link={draft.link} onChange={(link) => setDraft({ ...draft, link })} />
        </JoinOption>
      </div>
      {problem && <p className="text-xs text-destructive">{problem}</p>}
      {setProblem && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          The unit distribution is A set per coder. {setProblem}.
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => openGuide("Coders", "who-codes")}
          className="text-xs text-primary hover:underline"
        >
          Learn more about how coders join
        </button>
        <span className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={!changed || busy} onClick={() => join && onSave(join)}>
            Save
          </Button>
        </span>
      </div>
    </div>
  );
}

/** One way of joining: a radio button with what it means, and its refinement while it is chosen. */
function JoinOption({
  label,
  text,
  checked,
  onChoose,
  children,
}: {
  label: string;
  text: string;
  checked: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-start gap-2">
        <input type="radio" name="join" className="mt-1" checked={checked} onChange={onChoose} />
        <span>
          <span className="font-medium">{label}</span>
          <span className="block text-xs text-muted-foreground">{text}</span>
        </span>
      </label>
      {checked && <div className="pl-6">{children}</div>}
    </div>
  );
}
