import { useState } from "react";
import {
  CODER_SET,
  firstInvite,
  inviteKind,
  type CoderKind,
  type CrowdInvite,
  type DesignIssue,
  type Invite,
  type SetGroupResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { HelpButton } from "../../../help/HelpButton";
import { useSetCoders } from "../../../admin/queries";
import { InviteChecks } from "../coders/InviteChecks";
import { withOptional } from "../../../design/itemSettings";
import { IssueList } from "../IssueList";
import { issuesAt } from "../issues";
import { CoderSetDialog } from "./CoderSetDialog";
import { useCoderKind } from "./coderKind";
import { WHO_CODES } from "./whoCodes";
import { WhoCodesCards } from "./WhoCodesCards";
import { UnusedExpertsNotice } from "../coders/UnusedExpertsNotice";
import { openGuide } from "../guide/guideStore";

const labelClass = "flex flex-col gap-1 text-xs font-semibold";

/**
 * Who codes, and how they get in (the Study entry's `invite`,
 * docs/architecture.md §6): expert coders (each
 * with their own units, their coder sets, who sign in
 * with their email address on the study's link), or a crowd's link (for anyone: a survey, an
 * experiment, or a crowd; an optional participant id from the URL, a maximum of
 * coders). Whether one link's coders divide the units is each unit loop's.
 * The kind is chosen here (two cards; a new design has none) and can be
 * changed until the study's first deploy, which fixes it: then only that
 * kind's options are shown.
 */
export function InvitationSettings({
  invite,
  groups,
  issues,
  client,
  onChange,
}: {
  /** None: who codes isn't chosen yet. */
  invite: Invite | null;
  groups: SetGroupResponse[];
  issues: DesignIssue[];
  /** To make the coder set (absent: read only). */
  client?: ResearcherApi;
  onChange: (invite: Invite) => void;
}) {
  // The kind of coders the study's first deploy fixed (none: not deployed yet, or outside a design editor)
  const fixed = useCoderKind();
  return (
    <div className="flex flex-col gap-4">
      {fixed ? (
        <FixedKind kind={fixed} invite={invite} onChange={onChange} />
      ) : (
        <KindChoice invite={invite} client={client} onChange={onChange} />
      )}
      {invite && (!fixed || inviteKind(invite) === fixed) && (
        <InviteForm invite={invite} groups={groups} client={client} onChange={onChange} />
      )}
      <IssueList issues={issuesAt(issues, "invite")} />
    </div>
  );
}

type FormProps = { invite: Invite; groups: SetGroupResponse[]; client?: ResearcherApi; onChange: (i: Invite) => void };

/** How a kind's coders get in: the options of the invitation's kind. */
function InviteForm({ invite, groups, client, onChange }: FormProps) {
  return invite.mode === "coders" ? (
    <CodersForm invite={invite} groups={groups} client={client} />
  ) : (
    <CrowdForm invite={invite} onChange={onChange} />
  );
}

/**
 * Until the study's first deploy: expert coders or a crowd, as two cards
 * (none chosen in a new design). Switching starts from that kind's first
 * invitation; to a crowd while the study has expert coders, it says they
 * aren't used, and offers to delete them.
 */
function KindChoice({
  invite,
  client,
  onChange,
}: {
  invite: Invite | null;
  client?: ResearcherApi;
  onChange: (invite: Invite) => void;
}) {
  const kind = invite ? inviteKind(invite) : null;
  return (
    <>
      <WhoCodesCards
        value={kind}
        long={kind === null}
        learnMore={() => openGuide("Design", "modes")}
        onChoose={(chosen) => chosen !== kind && onChange(firstInvite(chosen))}
      />
      <p className="text-[11px] text-muted-foreground">
        {kind === null
          ? "Choose who codes: the study can be deployed once you have."
          : "You can change this until the study's first deploy, which fixes it."}
      </p>
      {kind === "crowd" && client && <UnusedExpertsNotice client={client} kind={kind} />}
    </>
  );
}

/**
 * After the study's first deploy: who codes is said, not chosen. A design
 * with another kind's invitation (or none) can take this kind's first one.
 */
function FixedKind({
  kind,
  invite,
  onChange,
}: {
  kind: CoderKind;
  invite: Invite | null;
  onChange: (invite: Invite) => void;
}) {
  const { icon: Icon, title, short } = WHO_CODES[kind];
  const fits = invite !== null && inviteKind(invite) === kind;
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2.5">
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className="h-4 w-4 text-primary" />
        {title}
      </span>
      <span className="text-[11px] text-muted-foreground">{short}. Fixed since the first deploy.</span>
      {!fits && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange(firstInvite(kind))}
        >
          Use {kind === "expert" ? "an invitation for expert coders" : "a crowd's invitation"}
        </Button>
      )}
      <button
        type="button"
        onClick={() => openGuide("Design", "modes")}
        className="self-start text-xs text-primary hover:underline"
      >
        Learn more about who codes
      </button>
    </div>
  );
}

function CodersForm({
  invite,
  groups,
  client,
}: {
  invite: Extract<Invite, { mode: "coders" }>;
  groups: SetGroupResponse[];
  client?: ResearcherApi;
}) {
  const [making, setMaking] = useState(false);
  const sets = groups.find((g) => g.name === CODER_SET)?.sets.length ?? 0;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-xs font-semibold">
          Coder sets
          <InfoTip label="About coder sets">
            The units&apos; column <span className="font-mono">coder_set</span> puts each unit in a coder set (
            <span className="font-mono">set01</span>, <span className="font-mono">anna</span>). You give each set to a
            coder on the Coders page; a set named after a coder goes to that coder. Test units (
            <span className="font-mono">test_set</span>: overlap, practice, gold) go to everyone.
          </InfoTip>
        </span>
        {client && (
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => setMaking(true)}>
            Make coder sets…
          </Button>
        )}
        <HelpButton topic="sets" label="Help: dividing units" />
      </div>
      {sets === 0 ? (
        <p className="text-[11px] text-amber-700 dark:text-amber-400">
          With their own units (the default for expert coders, see Coders), coders need coder sets: they say who codes
          which units. Make them here, or on the Coders page.
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {sets} coder set{sets === 1 ? "" : "s"}
          {client && <SetCodersCount client={client} />}.
        </p>
      )}
      <p className="text-xs">
        Coders sign in with their email address (each coder&apos;s, on the Coders page). The study has one link; send it
        to all of them.
      </p>
      {client && <InviteChecks client={client} invite={invite} />}
      {making && client && <CoderSetDialog client={client} groups={groups} onDone={() => setMaking(false)} />}
    </section>
  );
}

function CrowdForm({ invite, onChange }: { invite: CrowdInvite; onChange: (invite: Invite) => void }) {
  const set = <K extends keyof CrowdInvite>(key: K, value: CrowdInvite[K] | undefined) =>
    onChange(withOptional(invite, key, value));
  const count = (value: string) => (value === "" ? undefined : Math.max(1, Number(value)));
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={invite.participantParam !== undefined}
            onChange={(e) => set("participantParam", e.target.checked ? { param: "participant_id" } : undefined)}
          />
          Participant id from a URL parameter
          <HelpButton topic="online-panels" label="Help: online panels" />
        </label>
        {invite.participantParam && (
          <div className="flex flex-wrap items-end gap-3 pl-6">
            <label className={labelClass}>
              URL parameter
              <Input
                className="h-8 w-44 font-mono text-xs font-normal"
                value={invite.participantParam.param}
                onChange={(e) => set("participantParam", { ...invite.participantParam!, param: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              Pattern (optional)
              <Input
                className="h-8 w-44 font-mono text-xs font-normal"
                placeholder="e.g. [0-9a-f]{24}"
                value={invite.participantParam.pattern ?? ""}
                onChange={(e) =>
                  set(
                    "participantParam",
                    withOptional(invite.participantParam!, "pattern", e.target.value || undefined),
                  )
                }
              />
            </label>
            <label className="flex items-center gap-2 pb-2 text-xs">
              <input
                type="checkbox"
                checked={invite.participantParam.optional !== true}
                onChange={(e) =>
                  set("participantParam", {
                    ...invite.participantParam!,
                    optional: e.target.checked ? undefined : true,
                  })
                }
              />
              Required
            </label>
            <InfoTip label="About participant ids">
              The panel&apos;s id of the participant: <span className="font-mono">$session.participant_id</span> (use it
              in a panel&apos;s return link). It finds a returning coder; the coder has a random id of their own (the{" "}
              <span className="font-mono">coder</span> column of the results), and the participant id is personal data,
              in a download only if you choose so. Required: a link without it, or with a value not matching the
              pattern, doesn&apos;t start. Not required: a link without it starts a new coder.
            </InfoTip>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-xs font-semibold">
          Max. nr of coders
          <Input
            type="number"
            min={1}
            className="h-8 w-24 text-xs font-normal"
            placeholder="no limit"
            value={invite.maxCoders ?? ""}
            onChange={(e) => set("maxCoders", count(e.target.value))}
          />
          <InfoTip label="About the most coders">The link starts at most this many sessions (the sample size).</InfoTip>
        </label>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Whether the units are divided among the coders, or every coder codes all of them, is set per unit loop (its
        Units settings).
      </p>
    </section>
  );
}

/** How many coders have a coder set, after the number of sets. */
function SetCodersCount({ client }: { client: ResearcherApi }) {
  const coders = useSetCoders(client);
  if (!coders) return null;
  return coders.length === 0
    ? ", none given to a coder yet"
    : `, given to ${coders.length} coder${coders.length === 1 ? "" : "s"}`;
}
