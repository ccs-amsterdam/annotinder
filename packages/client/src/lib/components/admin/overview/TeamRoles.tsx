import type { Role } from "@annotinder/contracts";
import { selectClass } from "@/components/ui/select-class";

/** The roles on a study, with what each lets someone do. */
const ROLES: { value: Role; label: string; help: string }[] = [
  { value: "READ", label: "Read", help: "sees the study and downloads the results" },
  { value: "WRITE", label: "Write", help: "also edits the design, units and links" },
  { value: "ADMIN", label: "Admin", help: "also manages access, resets and deletes data" },
];

/** A select of the roles. */
export function RoleSelect({
  value,
  onChange,
  ...rest
}: {
  value: Role;
  onChange: (role: Role) => void;
  "aria-label"?: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <select {...rest} className={selectClass} value={value} onChange={(e) => onChange(e.target.value as Role)}>
      {ROLES.map((r) => (
        <option key={r.value} value={r.value}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

/** What the roles mean, and how people get access (the add form's info tip). */
export function RolesHelp() {
  return (
    <>
      <ul>
        {ROLES.map((r) => (
          <li key={r.value}>
            <strong className="font-medium text-foreground">{r.label}</strong>: {r.help}
          </li>
        ))}
      </ul>
      <p className="mt-2">
        People log in with this email address (verified by the login provider). They see the study once they have logged
        in; an invitation not used within 3 months expires.
      </p>
    </>
  );
}
