import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { urlParamKey, type DesignIssue, type SessionItem, type UrlParam } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../help/HelpButton";
import { IssueList } from "./IssueList";
import { issuesAt } from "./issues";
import { TabList } from "@/components/ui/tab-list";
import { hasUrlParams, SESSION_PART_LABELS, useSessionTab, type SessionTab } from "./session/sessionTab";
import { DisplaySettings } from "./session/DisplaySettings";
import { withOptional, withOptionals, withUrlParams } from "../../design/itemSettings";
import { selectClass } from "@/components/ui/select-class";

const labelClass = "flex flex-col gap-1 text-xs font-semibold";

/**
 * The design's Study entry (docs/architecture.md §6), opened from the tree's
 * Start row: a crowd's URL parameters (values a link carries, e.g. from a
 * panel: design variables `$var.<name>`, or coder details) and the display,
 * on a tab each (a team's: only the display). The public title is edited
 * above the tree, the normal end in its "At the end" row.
 */
export function SessionItemForm({
  item,
  issues,
  team = false,
  onChange,
}: {
  item: SessionItem;
  issues: DesignIssue[];
  /** A team's study: no URL parameters. */
  team?: boolean;
  onChange: (item: SessionItem) => void;
}) {
  const [tab, setTab] = useSessionTab();
  const withParams = hasUrlParams(item, team);
  // A team's design has no URL parameters to show: its display instead
  useEffect(() => {
    if (!withParams && tab === "urlParams") setTab("display");
  }, [withParams, tab, setTab]);
  const setDisplay = (display: NonNullable<SessionItem["display"]>) =>
    onChange(withOptional(item, "display", Object.keys(display).length > 0 ? display : undefined));
  return (
    <div className="flex flex-col gap-4">
      {withParams && (
        <TabList label="Start" tabs={SESSION_TABS} tab={tab} labels={SESSION_PART_LABELS} onChange={setTab} />
      )}
      {tab === "display" || !withParams ? (
        <DisplaySettings display={item.display} onChange={(display) => setDisplay(display)} />
      ) : (
        <UrlParamsSettings
          params={item.urlParams ?? []}
          issues={issuesAt(issues, "urlParams")}
          onChange={(params) => onChange(withUrlParams(item, params))}
        />
      )}
      <IssueList issues={issues.filter((i) => !i.path.includes("urlParams"))} />
    </div>
  );
}

/** The Study entry's tabs, when it has URL parameters (a crowd's). */
const SESSION_TABS: readonly SessionTab[] = ["display", "urlParams"];

/** The URL parameters a link takes. */
function UrlParamsSettings({
  params,
  issues,
  onChange,
}: {
  params: UrlParam[];
  issues: DesignIssue[];
  onChange: (params: UrlParam[]) => void;
}) {
  const add = () => {
    let n = params.length + 1;
    while (params.some((p) => p.name === `param_${n}`)) n++;
    onChange([...params, { name: `param_${n}` }]);
  };
  return (
    <section className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        Values added to the link, such as <span className="font-mono">?wave=2</span> or a panel&apos;s id. In the
        design, use them like answers: <span className="font-mono">$var.wave.value</span>.{" "}
        <HelpButton topic="session-parameters" label="Help: URL parameters">
          A parameter without a default is required: a link without it doesn&apos;t start. Built in:{" "}
          <span className="font-mono">$session.source</span> (the optional <span className="font-mono">?source=</span>{" "}
          of any link), and who the coder is: <span className="font-mono">$session.coder</span> (their random id),{" "}
          <span className="font-mono">$session.coder_name</span>,{" "}
          <span className="font-mono">$session.participant_id</span> (a panel&apos;s id from the link),{" "}
          <span className="font-mono">$session.email</span> and <span className="font-mono">$session.pseudo_id</span>{" "}
          (their pseudo-ID).
        </HelpButton>
      </p>
      {params.map((param, i) => (
        <ParamEditor
          key={i}
          param={param}
          issues={issuesAt(issues, i)}
          onChange={(next) => onChange(params.map((p, j) => (j === i ? next : p)))}
          onRemove={() => onChange(params.filter((_, j) => j !== i))}
        />
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={add}>
        <Plus className="h-3.5 w-3.5" /> URL parameter
      </Button>
    </section>
  );
}

type ValuesKind = "any" | "list" | "pattern";

/** One URL parameter: its name, URL key, values (any, a list or a pattern), default, and what it is (`UseChoice`). */
function ParamEditor({
  param,
  issues,
  onChange,
  onRemove,
}: {
  param: UrlParam;
  issues: DesignIssue[];
  onChange: (param: UrlParam) => void;
  onRemove: () => void;
}) {
  const kind: ValuesKind = param.values ? "list" : param.pattern !== undefined ? "pattern" : "any";
  const update = (patch: Partial<UrlParam>) => onChange(withOptionals(param, patch));
  const setKind = (next: ValuesKind) =>
    update({
      values: next === "list" ? [{ value: "a" }] : undefined,
      pattern: next === "pattern" ? "[0-9]+" : undefined,
    });
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className={labelClass}>
          Name
          <Input
            className="h-8 w-36 font-mono text-xs font-normal"
            value={param.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <label className={labelClass}>
          In the URL as
          <Input
            className="h-8 w-36 font-mono text-xs font-normal"
            placeholder={param.name}
            value={param.param ?? ""}
            onChange={(e) => update({ param: e.target.value || undefined })}
          />
        </label>
        <label className={labelClass}>
          Values
          <select
            className={`${selectClass} font-normal`}
            value={kind}
            onChange={(e) => setKind(e.target.value as ValuesKind)}
          >
            <option value="any">Any value</option>
            <option value="list">From a list</option>
            <option value="pattern">Matching a pattern</option>
          </select>
        </label>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          aria-label={`Remove ${param.name}`}
          onClick={onRemove}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      {param.values && (
        <ListValues
          values={param.values.map((v) => v.value)}
          onChange={(list) => update({ values: list.length > 0 ? list.map((value) => ({ value })) : [{ value: "" }] })}
        />
      )}
      {param.pattern !== undefined && (
        <label className={labelClass}>
          Pattern
          <Input
            className="h-8 w-56 font-mono text-xs font-normal"
            placeholder="e.g. [0-9]+"
            value={param.pattern}
            onChange={(e) => update({ pattern: e.target.value })}
          />
        </label>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className={labelClass}>
          Default
          <Input
            className="h-8 w-40 text-xs font-normal"
            placeholder="none: required"
            value={param.default ?? ""}
            onChange={(e) => update({ default: e.target.value || undefined })}
          />
        </label>
        <span className="text-[11px] text-muted-foreground">
          {param.default === undefined
            ? `Required: a link without ?${urlParamKey(param)}= doesn't start.`
            : "Used when the link has none."}
        </span>
      </div>
      <UseChoice detail={param.coderDetail} onChange={(coderDetail) => update({ coderDetail })} />
      <label className={labelClass}>
        Description (optional)
        <Input
          className="h-8 text-xs font-normal"
          value={param.description ?? ""}
          onChange={(e) => update({ description: e.target.value || undefined })}
        />
      </label>
      <IssueList issues={issues} />
    </div>
  );
}

/**
 * A URL parameter: a design variable (`$var.<name>`) or a coder detail,
 * kept with the coder and not usable in the design; a coder detail with
 * "personal data" is shown only to who may see coders' personal data.
 */
function UseChoice({
  detail,
  onChange,
}: {
  detail: UrlParam["coderDetail"];
  onChange: (detail: UrlParam["coderDetail"]) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={labelClass}>
        Use
        <select
          className={`${selectClass} font-normal`}
          value={detail ? "detail" : "design"}
          onChange={(e) => onChange(e.target.value === "detail" ? { personalData: true } : undefined)}
        >
          <option value="design">A design variable ($var)</option>
          <option value="detail">A coder detail</option>
        </select>
      </label>
      {detail && (
        <span className="flex items-center gap-1.5 text-xs">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={detail.personalData}
              onChange={(e) => onChange({ personalData: e.target.checked })}
            />
            Personal data
          </label>
          <HelpButton topic="session-parameters#coder-details" label="About coder details">
            A coder detail is kept with the coder, shown on the Coders page and in downloads, and can&apos;t be used in
            the design. Personal data is shown only to who may see coders&apos; personal data (API keys need the
            coders:details scope); without it, to whoever sees the coders.
          </HelpButton>
        </span>
      )}
    </div>
  );
}

/** A list of values, one per line (the text as typed, so empty lines can be added). */
function ListValues({ values, onChange }: { values: string[]; onChange: (values: string[]) => void }) {
  const [text, setText] = useState(values.join("\n"));
  return (
    <label className={labelClass}>
      List (one value per line)
      <textarea
        className="min-h-16 rounded-md border border-input bg-background p-2 font-mono text-xs font-normal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(
            e.target.value
              .split("\n")
              .map((v) => v.trim())
              .filter(Boolean),
          );
        }}
      />
    </label>
  );
}
