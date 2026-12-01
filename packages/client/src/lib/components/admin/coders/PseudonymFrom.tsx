import { useState } from "react";
import { isEmail, maskedText } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Makes a pseudonym from a coder's name or email address: its first and
 * last characters (1 and 1 by default) and, of an address, the domain if
 * kept (`k***s@uni.nl`). Says that the pseudonym then holds a hint of who
 * the coder is: it goes where pseudonyms go (downloads, assistants).
 */
export function PseudonymFrom({ sources, onMake }: { sources: string[]; onMake: (pseudonym: string) => void }) {
  const [source, setSource] = useState(sources[0] ?? "");
  const [first, setFirst] = useState(1);
  const [last, setLast] = useState(1);
  const [domain, setDomain] = useState(true);
  if (sources.length === 0) return null;
  const made = maskedText(source, { first, last, domain });
  return (
    <details className="rounded-md border p-2 text-xs">
      <summary className="cursor-pointer font-medium">Make it from the name or email address</summary>
      <div className="mt-2 flex flex-col gap-2">
        {sources.length > 1 && (
          <select
            aria-label="Make it from"
            className="rounded-md border bg-background px-2 py-1"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            {sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Count label="First characters" value={first} onChange={setFirst} />
          <Count label="Last characters" value={last} onChange={setLast} />
          {isEmail(source) && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={domain} onChange={(e) => setDomain(e.target.checked)} />
              Keep the domain
            </label>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono">{made}</span>
          <Button type="button" size="xs" variant="outline" onClick={() => onMake(made)}>
            Use it
          </Button>
        </div>
        <p className="text-amber-700 dark:text-amber-400">
          The pseudonym then holds a hint of who the coder is, and it goes where pseudonyms go: downloads and AI
          assistants.
        </p>
      </div>
    </details>
  );
}

function Count({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="flex items-center gap-1.5">
      {label}
      <Input
        type="number"
        min={0}
        max={9}
        className="h-7 w-14"
        value={value}
        onChange={(e) => onChange(Math.max(0, Math.min(9, Number(e.target.value) || 0)))}
      />
    </label>
  );
}
