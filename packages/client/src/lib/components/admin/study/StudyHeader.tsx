import type { Present, StudyResponse } from "@annotinder/contracts";
import { Archive, ChevronLeft, CircleHelp, Play, Send } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { DeployState } from "../../../admin/deployState";
import type { TabId } from "../../../admin/tabs";
import { CollapsibleHeader } from "../../../hooks/useCollapsingChrome";
import { openHelp } from "../../../help/helpStore";
import { GuideButton } from "../guide/GuideButton";
import { PresenceIndicator } from "./PresenceIndicator";
import { STUDY_PAGES } from "./studyPages";

/** The help topic the Help button opens on each page. */
const TAB_HELP: Record<TabId, string> = {
  Overview: "overview",
  Design: "design-editor",
  Units: "uploading-units",
  Coders: "coders-and-progress",
  Deploy: "previewing-and-publishing",
  Results: "results",
  Settings: "overview",
  Preview: "previewing-and-publishing",
};

/**
 * The study's header: back to the studies, which study (and switching to
 * another), its pages, who else is active in it, the guide, help and Preview. Hides while scrolling
 * down (useCollapsingChrome).
 */
export function StudyHeader({
  study,
  studies,
  tab,
  deploy,
  present,
  onTabChange,
  onBackToStudies,
  onSwitchStudy,
}: {
  study: StudyResponse;
  /** The researcher's studies, to switch to. */
  studies: StudyResponse[];
  tab: TabId;
  /** What waits to be deployed: the Deploy button says so. */
  deploy: DeployState;
  /** Who else is at work in the study (presence). */
  present: Present[];
  onTabChange: (tab: TabId) => void;
  onBackToStudies: () => void;
  onSwitchStudy: (studyId: number) => void;
}) {
  return (
    <CollapsibleHeader>
      <header className="border-b border-border bg-card/60 px-3 backdrop-blur-sm sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
          <div className="flex min-w-0 items-center gap-1">
            <IconButton icon={ChevronLeft} label="All studies" onClick={onBackToStudies} />
            <select
              aria-label="Study"
              value={study.id}
              onChange={(e) => onSwitchStudy(Number(e.target.value))}
              className="max-w-[16rem] truncate rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-semibold text-foreground hover:border-input focus:border-input focus:ring-1 focus:ring-primary focus:outline-none"
            >
              {studies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {study.archived && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                <Archive className="h-3 w-3" /> Archived
              </span>
            )}
          </div>

          <nav className="flex gap-0.5 overflow-x-auto" aria-label="Study">
            {STUDY_PAGES.map((page) =>
              page.id === "Deploy" && deploy.pending?.length ? (
                <DeployChangesButton
                  key={page.id}
                  state={deploy}
                  active={page.id === tab}
                  onClick={() => onTabChange(page.id)}
                />
              ) : (
                <PageButton key={page.id} page={page} active={page.id === tab} onClick={() => onTabChange(page.id)} />
              ),
            )}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <PresenceIndicator who={present} />
            <GuideButton page={tab} />
            <IconButton icon={CircleHelp} label="Help" onClick={() => openHelp(TAB_HELP[tab])} />
            <Button
              data-guide="preview"
              variant={tab === "Preview" ? "default" : "outline"}
              size="sm"
              onClick={() => onTabChange("Preview")}
              className="h-8 gap-1.5 text-xs"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Preview
            </Button>
          </div>
        </div>
      </header>
    </CollapsibleHeader>
  );
}

function PageButton({
  page,
  active,
  onClick,
}: {
  page: (typeof STUDY_PAGES)[number];
  active: boolean;
  onClick: () => void;
}) {
  const Icon = page.icon;
  return (
    <button
      type="button"
      data-guide={`tab-${page.id}`}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
        active
          ? "bg-wood/15 text-foreground ring-1 ring-wood/30 ring-inset"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {page.label}
    </button>
  );
}

/** The Deploy page's button while changes wait: filled, saying what waits on hover, and why it is blocked, if so. */
function DeployChangesButton({ state, active, onClick }: { state: DeployState; active: boolean; onClick: () => void }) {
  const waiting = `Not deployed yet: ${state.pending!.join("; ")}.`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-guide="tab-Deploy"
          aria-current={active ? "page" : undefined}
          aria-description={state.blocked ? `${waiting} Blocked: ${state.blocked}` : waiting}
          onClick={onClick}
          className={`relative flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-xs font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90 ${
            active ? "ring-2 ring-wood/50 ring-offset-1 ring-offset-background" : ""
          }`}
        >
          <Send className="h-3.5 w-3.5" />
          Deploy changes
          {state.blocked && (
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-card" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent className="flex flex-col gap-1">
        <span>{waiting}</span>
        {state.blocked && <span>Blocked: {state.blocked}</span>}
      </TooltipContent>
    </Tooltip>
  );
}
