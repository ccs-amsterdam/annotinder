import type { ReactNode } from "react";
import type { StudySecurity } from "@annotinder/contracts";
import { HelpButton } from "../../help/HelpButton";

/** What the study's sensitive actions are, for the help popovers. */
const SENSITIVE =
  "Sensitive actions: exporting or deleting the study, deleting answers or coders' data, changing who is on the study's team, and letting API keys or AI assistants do more.";

/** The new-study dialog's one security choice: on asks for both a recent sign-in and a second factor. */
export function ExtraSecurityCheckbox({
  security,
  onChange,
}: {
  security: StudySecurity;
  onChange: (security: StudySecurity) => void;
}) {
  const on = security.stepUp && security.secondFactor;
  return (
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => onChange({ stepUp: e.target.checked, secondFactor: e.target.checked })}
        />
        <span className="font-medium">Extra security for sensitive actions</span>
      </label>
      <HelpButton label="About extra security" topic="accounts#confirm-its-you">
        <p>
          For studies with sensitive data: before a sensitive action, you sign in again, with a second factor. You can
          change this later in Settings.
        </p>
        <p>{SENSITIVE}</p>
      </HelpButton>
    </div>
  );
}

/** Settings: what the study's sensitive actions need, each part on its own; `children` below them (its Save). */
export function SecurityCard({
  security,
  onChange,
  children,
}: {
  security: StudySecurity;
  onChange: (security: StudySecurity) => void;
  children?: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm shadow-sm">
      <legend className="flex items-center gap-1 px-1 text-sm font-semibold">
        Security
        <HelpButton label="About security" topic="accounts#confirm-its-you">
          <p>{SENSITIVE}</p>
          <p>Turning a part off asks you to confirm it&apos;s you, as it is now.</p>
        </HelpButton>
      </legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={security.stepUp}
          onChange={(e) => onChange({ ...security, stepUp: e.target.checked })}
        />
        Sign in again before a sensitive action
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={security.secondFactor}
          onChange={(e) => onChange({ ...security, secondFactor: e.target.checked })}
        />
        Sensitive actions need a login with a second factor
      </label>
      {children}
    </fieldset>
  );
}
