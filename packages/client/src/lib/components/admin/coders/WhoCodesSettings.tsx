import type { CoderKind, CrowdSettings } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyQuery, useUpdateStudyMutation, useWhoCodes } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { openGuide } from "../guide/guideStore";
import { CrowdSettingsForm } from "./CrowdSettingsForm";
import { UnusedExpertsNotice } from "./UnusedExpertsNotice";
import { WHO_CODES } from "./whoCodesText";
import { WhoCodesCards } from "./WhoCodesCards";

/**
 * Who codes in the study (docs/architecture.md §6.1): expert coders, who
 * sign in, or a crowd with one link. Chosen here (two cards), and fixed by
 * the first deploy. A crowd's settings (participant id, most coders) stay
 * editable.
 */
export function WhoCodesSettings({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  const who = useWhoCodes(client);
  const update = useUpdateStudyMutation(client);
  if (!study || !who) return null;
  const save = (body: { coderKind?: CoderKind; crowd?: CrowdSettings }) =>
    update.mutate({ id: study.id, body: { name: study.name, ...body } });
  return (
    <section data-guide="who-codes" className="flex flex-col gap-3">
      {who.locked && who.kind ? (
        <FixedKind kind={who.kind} />
      ) : (
        <>
          <WhoCodesCards
            value={who.kind}
            long={who.kind === null}
            learnMore={() => openGuide("Coders", "who-codes")}
            onChoose={(kind) => kind !== who.kind && save({ coderKind: kind })}
          />
          <p className="text-[11px] text-muted-foreground">
            {who.kind === null
              ? "Choose who codes: the study can be deployed once you have."
              : "You can change this until the study's first deploy, which fixes it."}
          </p>
        </>
      )}
      {who.kind === "crowd" && (
        <CrowdSettingsForm
          key={JSON.stringify(study.crowd)}
          crowd={study.crowd}
          busy={update.isPending}
          onSave={(crowd) => save({ crowd })}
        />
      )}
      {update.error && <p className="text-xs text-destructive">{update.error.message}</p>}
      {who.kind !== "expert" && <UnusedExpertsNotice client={client} kind={who.kind} />}
    </section>
  );
}

/** After the first deploy: who codes is said, not chosen. */
function FixedKind({ kind }: { kind: CoderKind }) {
  const { icon: Icon, title, short } = WHO_CODES[kind];
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2.5">
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className="h-4 w-4 text-primary" />
        {title}
      </span>
      <span className="text-[11px] text-muted-foreground">{short}. Fixed since the first deploy.</span>
      <Button
        type="button"
        variant="link"
        className="h-auto self-start p-0 text-xs"
        onClick={() => openGuide("Coders", "who-codes")}
      >
        Learn more about who codes
      </Button>
    </div>
  );
}
