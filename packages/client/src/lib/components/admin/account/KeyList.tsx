import { useMemo, useState } from "react";
import type { ApiKeyListed, ApiKeyResponse } from "@annotinder/contracts";
import { Bot, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SCOPE_TEXT, expiryText, keyActive, keyClientText, keyStudiesText } from "../../../admin/apiScopes";
import { KeyEditor } from "./KeyEditor";
import { KeyUsage } from "./KeyUsage";
import type { StudyChoice } from "./KeyFields";

/** The user's keys, each with its scopes, studies and state, to edit (in a dialog) or revoke. */
export function KeyList({
  client,
  keys,
  studies,
  off,
  onChanged,
  onRevoke,
}: {
  client: ResearcherApi;
  keys: ApiKeyListed[] | null;
  studies: readonly StudyChoice[];
  off: boolean;
  onChanged: () => Promise<void>;
  onRevoke: (key: ApiKeyResponse) => Promise<void>;
}) {
  const [editing, setEditing] = useState<ApiKeyListed | null>(null);
  const names = useMemo(() => new Map(studies.map((s) => [s.id, s.name])), [studies]);
  return (
    <>
      <ul className="flex flex-col divide-y divide-border text-xs">
        {keys?.map((key) => (
          <KeyRow
            key={key.id}
            apiKey={key}
            names={names}
            off={off}
            onEdit={() => setEditing(key)}
            onRevoke={() => void onRevoke(key)}
          />
        ))}
        {keys?.length === 0 && <li className="py-3 text-muted-foreground">No keys yet.</li>}
      </ul>
      {editing && (
        <Dialog open onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto text-xs">
            <DialogHeader>
              <DialogTitle>Edit “{editing.label}”</DialogTitle>
            </DialogHeader>
            <KeyEditor
              client={client}
              apiKey={editing}
              studies={studies}
              onDone={(saved) => {
                setEditing(null);
                if (saved) void onChanged();
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** One key: its name, kind and state, then scopes, studies, use; Edit and Revoke. */
function KeyRow({
  apiKey: key,
  names,
  off,
  onEdit,
  onRevoke,
}: {
  apiKey: ApiKeyListed;
  names: ReadonlyMap<number, string>;
  off: boolean;
  onEdit: () => void;
  onRevoke: () => void;
}) {
  const active = keyActive(key);
  return (
    <li className={`flex items-start justify-between gap-3 py-3 ${active ? "" : "opacity-60"}`}>
      <span className="flex gap-3">
        <span className="mt-0.5 text-muted-foreground" aria-hidden>
          {key.audience === "mcp" ? <Bot className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{key.label}</span>
            <code className="text-muted-foreground">{key.prefix}…</code>
            {!active && <StateBadge apiKey={key} />}
          </span>
          <span className="text-muted-foreground">
            {key.scopes.map((s) => SCOPE_TEXT[s].label).join(", ")} · {keyClientText(key)}
          </span>
          <span className="text-muted-foreground">In {keyStudiesText(key, names)}</span>
          <span className="text-muted-foreground">
            {key.revokedAt
              ? `revoked ${new Date(key.revokedAt).toLocaleDateString()}`
              : `${expiryText(key)} · last used ${key.lastUsed ? new Date(key.lastUsed).toLocaleDateString() : "never"}${key.lastAddress ? ` from ${key.lastAddress}` : ""}`}
          </span>
          {!key.revokedAt && <KeyUsage usage={key.usage} />}
        </span>
      </span>
      <span className="flex shrink-0 gap-1">
        {active && (
          <Button variant="outline" size="sm" onClick={onEdit}>
            Edit
          </Button>
        )}
        {!key.revokedAt && (
          <Button variant="ghost" size="sm" className="text-destructive" onClick={onRevoke} disabled={off}>
            Revoke
          </Button>
        )}
      </span>
    </li>
  );
}

/** Revoked or expired. */
function StateBadge({ apiKey }: { apiKey: ApiKeyListed }) {
  return (
    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
      {apiKey.revokedAt ? "Revoked" : "Expired"}
    </span>
  );
}
