import type { ApiScope } from "@annotinder/contracts";
import { SCOPE_TEXT, toggleScope } from "../../../admin/apiScopes";

/** A study to choose from: its id and name. */
export interface StudyChoice {
  id: number;
  name: string;
}

/**
 * The scopes of a key as checkboxes: `options` are those offered, `value`
 * those ticked (coders' personal data only with Read answers).
 */
export function ScopeChecks({
  options,
  value,
  onChange,
  legend = "It may",
}: {
  options: readonly ApiScope[];
  value: readonly ApiScope[];
  onChange: (scopes: ApiScope[]) => void;
  legend?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-1 text-xs">
      <legend className="mb-1 font-medium">{legend}</legend>
      {options.map((scope) => (
        <label key={scope} className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={value.includes(scope)}
            onChange={(e) => onChange(toggleScope(value, scope, e.target.checked).filter((s) => options.includes(s)))}
          />
          <span>
            <span className="font-medium">{SCOPE_TEXT[scope].label}</span>{" "}
            <span className="text-muted-foreground">{SCOPE_TEXT[scope].description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Which studies a key reaches: every study the user has a role in (null),
 * or only the ticked ones. `allowAll: false`: only a choice of studies (an
 * MCP key already limited, which can't get more).
 */
export function StudyPicker({
  studies,
  value,
  onChange,
  allowAll = true,
}: {
  studies: readonly StudyChoice[];
  value: number[] | null;
  onChange: (studies: number[] | null) => void;
  allowAll?: boolean;
}) {
  const toggle = (id: number, on: boolean) =>
    onChange(on ? [...(value ?? []), id] : (value ?? []).filter((x) => x !== id));
  return (
    <fieldset className="flex flex-col gap-1 text-xs">
      <legend className="mb-1 font-medium">In</legend>
      <label className="flex items-center gap-2">
        <input type="radio" checked={value === null} disabled={!allowAll} onChange={() => onChange(null)} />
        every study you have a role in, also new ones
      </label>
      <label className="flex items-center gap-2">
        <input type="radio" checked={value !== null} onChange={() => onChange(value ?? [])} />
        only these studies (it can't create studies)
      </label>
      {value !== null && (
        <div className="ml-5 flex max-h-40 flex-col gap-0.5 overflow-y-auto">
          {studies.map((study) => (
            <label key={study.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={value.includes(study.id)}
                onChange={(e) => toggle(study.id, e.target.checked)}
              />
              {study.name}
            </label>
          ))}
          {studies.length === 0 && <span className="text-muted-foreground">No studies yet.</span>}
        </div>
      )}
    </fieldset>
  );
}
