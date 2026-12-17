import type { ReactNode } from "react";
import { AlertTriangle, CircleCheck, CircleDot, Loader2 } from "lucide-react";
import { deployIssueText, type DeployIssue, type DeploymentResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { DeployHistory } from "../DeployHistory";
import { LiveControls } from "../LiveControls";

/** The Deploy page while it loads. */
export function DeployPageLoading() {
  return (
    <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading…
    </div>
  );
}

/** Whether the study is live or paused, with the buttons to change it; below, `children` (how coders join). */
export function LiveStatus({
  client,
  deployment,
  children,
}: {
  client: ResearcherApi;
  deployment: DeploymentResponse;
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {deployment.active
            ? "The study is live: coders get units."
            : "The study is paused: coders get no new units until you resume it."}
        </span>
        <LiveControls client={client} deployment={deployment} />
      </div>
      {children}
    </section>
  );
}

/** The last deploy went through, with its warnings (`openCoders`: by those about coders). */
export function DeployedNotice({ warnings, openCoders }: { warnings: DeployIssue[]; openCoders: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">
      <h2 className="flex items-center gap-1.5 font-medium">
        <CircleCheck className="h-4 w-4 text-emerald-600" /> Deployed
      </h2>
      {warnings.map((w, i) => (
        <p key={i} className="flex gap-2 rounded-md bg-amber-500/10 p-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {deployIssueText(w)} {w.coders && openCoders}
          </span>
        </p>
      ))}
    </section>
  );
}

/** Nothing left to deploy: coders use the live version. */
export function AllDeployed({ liveNumber }: { liveNumber: number | null }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-5 text-sm">
      <CircleDot className="h-4 w-4 text-ember" />
      Everything is deployed: coders use v{liveNumber}. Edit the design, the units or which units coders get to change
      it.
    </div>
  );
}

/** Before the first deploy, without a saved design. */
export function NoDesignYet({ onOpenDesign }: { onOpenDesign: () => void }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 text-sm">
      Nothing to deploy yet: save a design first.{" "}
      <Button variant="link" className="h-auto p-0" onClick={onOpenDesign}>
        Open Questions
      </Button>
    </div>
  );
}

/** The deploys so far, each with its note. */
export function DeploysSection({ client }: { client: ResearcherApi }) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">
        Deploys <span className="font-normal text-muted-foreground">what each deploy made live, with its note</span>
      </h2>
      <DeployHistory client={client} />
    </section>
  );
}
