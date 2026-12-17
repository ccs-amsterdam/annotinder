import { useState } from "react";
import type { Connection, DetailsShown, TeamOverview } from "@annotinder/contracts";
import type { Team } from "./useTeam";

const CHOICES: { value: DetailsShown; label: string }[] = [
  { value: "shared", label: "while we share a team study" },
  { value: "always", label: "always" },
];

/** Who may see the coder's name and address, and the researchers they are connected with. */
export function TeamSettingsTab({ team }: { team: Team }) {
  const { overview } = team;
  if (!overview) return null;
  return (
    <div className="mt-4 flex flex-col gap-6 text-sm">
      <DetailsShownField value={overview.detailsShown} onChange={(v) => void team.setDetailsShown(v)} />
      <ConnectedResearchers overview={overview} />
    </div>
  );
}

/** Who may see the coder's details; the choice shows at once, while it is saved. */
function DetailsShownField({ value, onChange }: { value: DetailsShown; onChange: (value: DetailsShown) => void }) {
  const [chosen, setChosen] = useState(value);
  const choose = (next: DetailsShown) => {
    setChosen(next);
    onChange(next);
  };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 font-medium">Researchers I&apos;ve worked with can see my name and address</legend>
      {CHOICES.map((c) => (
        <label key={c.value} className="flex items-center gap-2">
          <input type="radio" name="details-shown" checked={chosen === c.value} onChange={() => choose(c.value)} />
          {c.label}
        </label>
      ))}
    </fieldset>
  );
}

/** The researchers the coder is connected with: name, address, and the team studies they share (a click lists them). */
function ConnectedResearchers({ overview }: { overview: TeamOverview }) {
  const researchers = overview.connections.filter((c) => c.researcher);
  return (
    <section aria-label="Researchers you know">
      <h2 className="text-sm font-semibold text-muted-foreground">Researchers you know</h2>
      {researchers.length === 0 ? (
        <p className="mt-2 text-muted-foreground">None yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border">
          {researchers.map((c) => (
            <ResearcherRow key={c.userId} connection={c} overview={overview} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ResearcherRow({ connection, overview }: { connection: Connection; overview: TeamOverview }) {
  const [open, setOpen] = useState(false);
  const { userId, name, email, studies } = connection;
  const titles = overview.studies
    .filter((s) => !s.leftAt && s.researchers.some((r) => r.userId === userId))
    .map((s) => s.title ?? "Untitled study");
  return (
    <li className="px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{name ?? email ?? `User ${userId}`}</span>
        {name && email && <span className="text-muted-foreground">{email}</span>}
        <button
          type="button"
          className="ml-auto cursor-pointer text-xs text-muted-foreground underline-offset-2 hover:underline"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {studies} team {studies === 1 ? "study" : "studies"} together
        </button>
      </div>
      {open && titles.length > 0 && (
        <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
          {titles.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </li>
  );
}
