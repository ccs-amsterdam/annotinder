import { RefreshCw } from "lucide-react";
import type { RecruiterView } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { PageSection } from "./PageSection";

const COUNTS = [
  ["started", "Started"],
  ["complete", "Completed"],
  ["screenout", "Screened out"],
  ["quit", "Stopped"],
] as const;

/** Sessions started and ended, in all and per day. */
export function RecruiterProgress({ view, onRefresh }: { view: RecruiterView; onRefresh: () => void }) {
  const { total } = view;
  const ongoing = total.started - total.complete - total.screenout - total.quit;
  return (
    <PageSection title="Progress">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {COUNTS.map(([key, label]) => (
          <Count key={key} label={label} value={total[key]} />
        ))}
        <Count label="Not ended yet" value={ongoing} />
      </div>
      <DaysTable days={view.days} />
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        Days in UTC. Counts only: no answers and nothing about who the participants are.
        <Button size="xs" variant="ghost" onClick={onRefresh}>
          <RefreshCw />
          Refresh
        </Button>
      </div>
    </PageSection>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

/** Per day, newest first. */
function DaysTable({ days }: { days: RecruiterView["days"] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
            <th className="p-2 font-medium">Day</th>
            {COUNTS.map(([key, label]) => (
              <th key={key} className="p-2 text-right font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...days].reverse().map((d) => (
            <tr key={d.day} className="border-b last:border-0">
              <td className="p-2 tabular-nums">{d.day}</td>
              {COUNTS.map(([key]) => (
                <td key={key} className="p-2 text-right tabular-nums">
                  {d[key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
