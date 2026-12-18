import { useState } from "react";
import { designItems, type DesignVersion, type TopLevelItem } from "@annotinder/contracts";
import { hasUnitChanges } from "../../admin/unitChanges";
import { firstDeployReopenMinutes } from "../../admin/deploy";
import { Loader2, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { diffDesigns, summarizeChanges, valueChanges, type DesignChange } from "../../design/diff";
import { HelpButton } from "../../help/HelpButton";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { useDeploymentQuery, usePendingChangesQuery } from "../../admin/queries";
import { DesignToDeploy } from "./deploy/DesignToDeploy";
import { FirstDeploySettings } from "./deploy/FirstDeploySettings";
import { DistributionToDeploy, NewUnitsMessage, UnitsToDeploy } from "./deploy/UnitsToDeploy";

/** Settings deployed with this deploy: left out, unchanged. */
export interface DeploySettings {
  /** The study's `reopenMinutes` (the first deploy asks). */
  reopenMinutes?: number | null;
  /** What returning coders who got new units are told; null: nothing. */
  newUnitsMessage?: string | null;
}

/** Which drafts besides the design go with a deploy (left out: they stay drafts). */
export interface DeployParts {
  /** The draft units and sets. */
  units: boolean;
  /** The Coders setup (the Coders page: how coders get units, who can join, the participant id, the most coders). */
  distribution: boolean;
}

interface DeployPanelProps {
  client: ResearcherApi;
  /** "When coders finish" in the study's Settings: where the first deploy's choice starts. */
  studyReopenMinutes: number | null;
  /** A crowd study (coders come by the link): what the first deploy recommends goes by it. */
  byLink: boolean;
  /** A design version to deploy (a draft that isn't live); null: none, the live one stays. */
  version: DesignVersion | null;
  versionNumber: number;
  /** The version coders use now; null if nothing was deployed yet. */
  live: DesignVersion | null;
  liveNumber: number | null;
  /**
   * Deploys: the design version (null: keep the live one; its note stored first,
   * empty: none), the drafts of the other parts or not, and the settings.
   */
  onDeploy: (
    version: DesignVersion | null,
    note: string,
    parts: DeployParts,
    settings: DeploySettings,
  ) => Promise<unknown>;
}

/**
 * Deploying (docs/architecture.md §8.4): everything is a draft until
 * deployed. A later deploy says first which parts changed, then lists
 * them, each with a checkbox (what is left out stays a draft): the
 * questions (the design's draft version: what changed compared with the
 * live one, and a version note), the units and sets (and what returning
 * coders who get new ones are told), and the Coders setup (the Coders
 * page). Parts without changes are left out. The first deploy lists none
 * (everything goes, as the first version): it asks whether coders lose
 * access when they finish (recommended by the kind of study: a team keeps
 * it, a crowd loses it after three hours). The Deploy page's content.
 *
 * Mount it with a `key` per design version (`deployPanelKey`), so the note
 * starts fresh.
 */
export function DeployPanel({
  client,
  studyReopenMinutes,
  byLink,
  version,
  versionNumber,
  live,
  liveNumber,
  onDeploy,
}: DeployPanelProps) {
  const [state, setState] = useState<{ step: "confirm" } | { step: "deploying" } | { step: "error"; message: string }>({
    step: "confirm",
  });
  const pending = usePendingChangesQuery(client).data;
  const firstDeploy = liveNumber === null;
  const unitChanges = pending?.units ?? null;
  const unitsChanged = unitChanges !== null && hasUnitChanges(unitChanges);
  const [withDesign, setWithDesign] = useState(true);
  const [withUnits, setWithUnits] = useState(true);
  const [withDistribution, setWithDistribution] = useState(true);
  const deployDesign = version !== null && (withDesign || firstDeploy);
  const deployUnits = firstDeploy || (unitsChanged && withUnits);
  // The Coders setup (the Coders page: how coders get units, who can join, the participant id, the most coders); the first deploy takes it as it is
  const distributionChanged = !firstDeploy && !!pending?.distribution;
  const deployDistribution = firstDeploy || (distributionChanged && withDistribution);
  const [reopenMinutes, setReopenMinutes] = useState(() => firstDeployReopenMinutes(studyReopenMinutes, byLink));
  const currentMessage = useDeploymentQuery(client).data?.newUnitsMessage;
  const [message, setMessage] = useState<string | null>(null);
  const newUnitsMessage = message ?? currentMessage ?? "";

  const liveItems = live ? (designItems(live) as TopLevelItem[]) : [];
  const draftItems = version ? (designItems(version) as TopLevelItem[]) : [];
  const changes = version && live ? diffDesigns(liveItems, draftItems) : null;
  const valueWarnings = version && live ? valueChanges(liveItems, draftItems) : [];
  const [note, setNote] = useState(() => version?.note ?? suggestedNote(changes, live === null));
  async function deploy() {
    setState({ step: "deploying" });
    try {
      await onDeploy(
        deployDesign ? version : null,
        note.trim(),
        { units: deployUnits, distribution: deployDistribution },
        {
          ...(firstDeploy ? { reopenMinutes } : {}),
          ...(message !== null ? { newUnitsMessage: message.trim() || null } : {}),
        },
      );
      setState({ step: "confirm" });
    } catch (e) {
      setState({ step: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  const nothing = !deployDesign && !deployUnits && !(distributionChanged && withDistribution);
  const changed = [
    version !== null && "the questions",
    unitsChanged && "the units",
    distributionChanged && "the Coders setup",
  ].filter((p): p is string => typeof p === "string");
  return (
    <div data-guide="deploy" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 className="text-lg font-medium">Deploy</h2>
        <p className="text-sm text-muted-foreground">
          {firstDeploy ? (
            "This study is not deployed yet, so coders cannot see it. Deploying makes everything live at once. After that, you can still make changes: they are kept as drafts until you deploy again."
          ) : (
            <ChangesSummary changed={changed} liveNumber={liveNumber} />
          )}
        </p>
      </div>
      <div className="space-y-4 text-sm">
        {firstDeploy ? (
          <FirstDeploySettings byLink={byLink} reopenMinutes={reopenMinutes} onReopenMinutesChange={setReopenMinutes} />
        ) : (
          <>
            {version !== null && (
              <DesignToDeploy
                versionNumber={versionNumber}
                liveNumber={liveNumber}
                included={deployDesign}
                onIncludedChange={setWithDesign}
                changes={changes}
                valueWarnings={valueWarnings}
                note={note}
                onNoteChange={setNote}
              />
            )}
            {unitsChanged && (
              <UnitsToDeploy changes={unitChanges} included={deployUnits} onIncludedChange={setWithUnits}>
                <NewUnitsMessage value={newUnitsMessage} onChange={setMessage} />
              </UnitsToDeploy>
            )}
            {distributionChanged && (
              <DistributionToDeploy included={withDistribution} onIncludedChange={setWithDistribution} />
            )}
          </>
        )}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          What happens when you deploy
          <HelpButton topic="changing-a-live-design" label="What happens when you deploy">
            <ul className="list-disc space-y-1 pl-4">
              <li>
                {firstDeploy
                  ? "Coders can start."
                  : "Coders who are working now switch to it when they next save an answer; new coders start with it."}
              </li>
              {!firstDeploy && (
                <li>Answers already given stay linked to the design version and unit versions they were given with.</li>
              )}
              {deployDesign && (
                <li>
                  Questions v{versionNumber} becomes read only. To change it later, you edit a new draft and deploy
                  that.
                </li>
              )}
            </ul>
          </HelpButton>
        </div>

        {state.step === "error" && <p className="text-destructive">{state.message}</p>}
      </div>

      <div>
        <Button
          onClick={() => void deploy()}
          disabled={state.step === "deploying" || nothing || (!firstDeploy && !pending)}
        >
          {state.step === "deploying" ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <Rocket className="mr-1.5 h-4 w-4" />
          )}
          Deploy
        </Button>
      </div>
    </div>
  );
}

/**
 * What a later deploy changes, in words: which parts changed (and that
 * they can be left out, when there are more), and the questions' version
 * coders use now.
 */
function ChangesSummary({ changed, liveNumber }: { changed: string[]; liveNumber: number | null }) {
  const live = `Coders use Questions v${liveNumber} now.`;
  if (changed.length === 0) return <>Nothing changed since the last deploy. {live}</>;
  const parts =
    changed.length === 1 ? changed[0] : `${changed.slice(0, -1).join(", ")} and ${changed[changed.length - 1]}`;
  return (
    <>
      Changes were made to {parts}.{" "}
      {changed.length > 1 && "You can deploy them all at once, or uncheck the ones you don't want to deploy now. "}
      {live}
    </>
  );
}

/** The note a version without one starts with: what changed since the live version, or that it is the first. */
function suggestedNote(changes: DesignChange[] | null, first: boolean): string {
  if (changes) return summarizeChanges(changes);
  return first ? "First version" : "";
}
