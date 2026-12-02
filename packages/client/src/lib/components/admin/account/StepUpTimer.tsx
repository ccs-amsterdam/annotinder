import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";

/** Whole minutes left until `until` (at least 1 while some is left); 0: none. */
function minutesLeft(until: Date | string | null, now = Date.now()): number {
  if (!until) return 0;
  const ms = new Date(until).getTime() - now;
  return ms > 0 ? Math.max(1, Math.round(ms / 60_000)) : 0;
}

/**
 * How long sensitive actions (keys, deleting data, letting AI deploy or read
 * data, ...) still work without logging in again (step-up,
 * docs/security.md): `freshUntil` from `getMe`, counting down. Each
 * sensitive action moves it on; nothing is shown once it has passed.
 */
export function StepUpTimer({ freshUntil }: { freshUntil: Date | string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = minutesLeft(freshUntil, now);
  if (minutes === 0) return null;
  return (
    <div className="flex items-center gap-1.5 text-muted-foreground" title="Without logging in again">
      <ShieldCheck className="h-3.5 w-3.5 text-leaf-strong" />
      Sensitive actions: {minutes} min left
    </div>
  );
}
