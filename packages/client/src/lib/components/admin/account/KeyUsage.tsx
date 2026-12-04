import type { KeyUsageDay } from "@annotinder/contracts";
import { keyUsageText } from "../../../admin/logText";

/**
 * A key's activity of the last days (docs/security.md "Logs and
 * retention"): a small bar per day and the totals in words, so a key that
 * is busy while its owner isn't stands out.
 */
export function KeyUsage({ usage }: { usage: readonly KeyUsageDay[] }) {
  const most = Math.max(1, ...usage.map((day) => day.requests));
  return (
    <span className="flex items-center gap-2 text-muted-foreground">
      <span className="flex h-3 items-end gap-px" aria-hidden>
        {usage.map((day) => (
          <span
            key={day.day}
            title={`${day.day}: ${day.requests.toLocaleString()} requests`}
            className={day.requests > 0 ? "w-1 bg-primary/70" : "w-1 bg-muted"}
            style={{ height: `${day.requests > 0 ? Math.max(20, (100 * day.requests) / most) : 20}%` }}
          />
        ))}
      </span>
      {keyUsageText(usage)}
    </span>
  );
}
