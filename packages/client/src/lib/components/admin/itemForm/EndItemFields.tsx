import type { DesignIssue, DesignItem, EndItem } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { HelpButton } from "../../../help/HelpButton";
import { IssueList } from "../IssueList";
import { issuesAt } from "../issues";
import {
  redirectKind,
  withOptional,
  withRedirect,
  type EndTexts,
  type RedirectKind,
} from "../../../design/itemSettings";
import { selectClass } from "@/components/ui/select-class";

/**
 * An end item's outcome, message and where coders are sent next. With
 * `studyEnd`: the study's normal end, which has no outcome (always complete).
 */
export function EndItemFields({
  item,
  onChange,
  issues,
  studyEnd = false,
}: {
  item: EndItem;
  onChange: (updated: DesignItem) => void;
  issues: DesignIssue[];
  studyEnd?: boolean;
}) {
  return (
    <div className={studyEnd ? "flex flex-col gap-3" : "flex flex-col gap-3 border-t border-border/60 pt-4"}>
      <div className={studyEnd ? "hidden" : "flex flex-col gap-1.5"}>
        <span className="flex items-center gap-1.5">
          <label className="text-xs font-semibold text-foreground">Outcome</label>
          <HelpButton topic="end-items" label="Help: ending a session" />
        </span>
        <select
          className="h-9 rounded-md border border-input bg-background px-3 text-xs"
          value={item.outcome}
          onChange={(e) => onChange({ ...item, outcome: e.target.value as EndItem["outcome"] })}
        >
          <option value="screenout">Screened out (not eligible)</option>
          <option value="complete">Complete</option>
        </select>
      </div>
      <EndTextFields end={item} outcome={item.outcome} issues={issues} onChange={onChange} />
    </div>
  );
}

/**
 * An end's message and where coders are sent next: of an end item, the
 * study's normal end, or a gold check's end (`outcome`: the default
 * setting name for a panel's return link goes by it).
 */
export function EndTextFields<T extends EndTexts>({
  end,
  outcome,
  issues,
  onChange,
}: {
  end: T;
  outcome: EndItem["outcome"];
  issues: DesignIssue[];
  onChange: (updated: T) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-foreground">Message (optional)</label>
        <Textarea
          value={end.message ?? ""}
          rows={3}
          onChange={(e) => onChange(withOptional(end, "message", e.target.value || undefined))}
          placeholder="Thank you for your time."
        />
        <IssueList issues={issuesAt(issues, "message")} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-foreground">Then send coders to</label>
        <select
          aria-label="Redirect"
          className={`${selectClass} w-fit`}
          value={redirectKind(end)}
          onChange={(e) => onChange(withRedirect(end, e.target.value as RedirectKind, outcome))}
        >
          <option value="">Nowhere: they stay on the end screen</option>
          <option value="setting">A panel's return link (set per run, in the study's Settings)</option>
          <option value="url">This URL</option>
        </select>
        {end.redirectSetting !== undefined && (
          <>
            <Input
              aria-label="Setting name"
              value={end.redirectSetting}
              onChange={(e) => onChange({ ...end, redirectSetting: e.target.value })}
              placeholder="panel_complete"
              className="w-60 font-mono text-xs"
            />
            <span className="text-[11px] text-muted-foreground">
              The URL itself goes in the study&apos;s Settings, under this name: a panel gives each run its own links.
            </span>
          </>
        )}
        {end.redirectUrl !== undefined && (
          <Input
            value={end.redirectUrl}
            onChange={(e) => onChange({ ...end, redirectUrl: e.target.value })}
            placeholder="https://example.org/thanks?id=$var.pid.value"
            className="font-mono text-xs"
          />
        )}
        <IssueList issues={[...issuesAt(issues, "redirectUrl"), ...issuesAt(issues, "redirectSetting")]} />
      </div>
    </>
  );
}
