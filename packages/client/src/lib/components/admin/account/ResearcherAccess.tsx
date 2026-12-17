import { useState } from "react";
import type { MeResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ServerApi } from "../../../api/serverApi";
import { errorText } from "../../../api/httpResearcherApi";
import { formatWhen } from "../../../admin/format";
import { HelpButton } from "../../../help/HelpButton";

/**
 * The account part of the studies page (docs/accounts.md): a user who isn't a
 * researcher yet sees how to become one (a request, or an invitation from
 * the admins); a researcher sees what they use of their limits.
 */
export function ResearcherAccess({
  server,
  me,
  onMe,
}: {
  server: ServerApi;
  me: MeResponse;
  onMe: (me: MeResponse) => void;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const noticeLine = notice && (
    <p
      className={`rounded-md p-3 text-sm ${notice.ok ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}
    >
      {notice.text}
    </p>
  );

  if (me.role !== "user") {
    const { studies, units } = me.limits;
    const allowed = [
      studies != null && count(studies, "study", "studies"),
      units != null && count(units, "unit", "units"),
    ]
      .filter(Boolean)
      .join(" and ");
    const shown = me.usage.studies > 0 || allowed !== "";
    return (
      <>
        {noticeLine}
        {shown && (
          <div className="text-xs text-muted-foreground">
            <p>
              You have {count(me.usage.studies, "study", "studies")} with {count(me.usage.units, "unit", "units")}.
            </p>
            {allowed && <p>Your plan allows up to {allowed}.</p>}
          </div>
        )}
      </>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      {noticeLine}
      <h2 className="flex items-center gap-1.5 font-medium">
        Creating studies needs a researcher account <HelpButton topic="accounts" label="Help: accounts" />
      </h2>
      <p className="text-sm text-muted-foreground">
        You can code, and work on studies that researchers shared with you (they appear below). To create your own
        studies, become a researcher: when this server&apos;s admins invite your email address
        {me.canRequestResearcher ? ", or by asking here" : ""}.
      </p>
      {me.researcherRequest ? (
        <p className="text-sm">You asked {formatWhen(me.researcherRequest.at)}. An admin will look at it.</p>
      ) : (
        me.canRequestResearcher && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              server
                .requestResearcher(message)
                .then(onMe)
                .catch((err: unknown) => setNotice({ ok: false, text: errorText(err) }))
                .finally(() => setBusy(false));
            }}
          >
            <Textarea
              rows={2}
              placeholder="Who you are and what for (e.g. PhD student at the UvA, coding news articles)"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <Button type="submit" className="w-fit" disabled={busy}>
              Ask for a researcher account
            </Button>
          </form>
        )
      )}
    </section>
  );
}

/** "1 study", "1,240 units". */
const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
