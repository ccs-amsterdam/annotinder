/**
 * A coder as researchers see them (docs/coder-identity.md §2): their id, and
 * next to it the first of name, email address and participant id they have
 * and the researcher may see, else the pseudonym (`label`).
 */
export function CoderName({ id, label }: { id: string; label: string }) {
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="font-mono text-xs text-muted-foreground">{id}</span>{" "}
      {label !== id && <span className="font-medium">{label}</span>}
    </span>
  );
}
