import { useState } from "react";
import { Copy } from "lucide-react";
import type { CoderDeletion, ParticipantIdsKept } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import type { CoderNames } from "../../../admin/coderNames";
import { useCoderDeletionMutations } from "../../../admin/queries";
import { deletionTarget, type DeletionTarget } from "./deletionTarget";
import { formatWhen } from "../../../admin/format";
import { MoreButton } from "../listControls";

// Deleting coders' data (docs/coder-identity.md §8), from the Coders page:
// finding coders, confirming (and choosing what the deletion log keeps of
// their participant ids), and the log of deleted coders.

/**
 * Coders whose data was deleted: kept with the ids downloaded results use,
 * so they can be deleted there too (also in the download,
 * deleted_coders.csv), and the participant ids (or their hashes) to pass on
 * to the panel. Newest first, a page at a time (`list` reads the next);
 * searched by pasted participant ids.
 */
export function DeletionLog({
  deletions,
  list,
  onSearch,
}: {
  deletions: CoderDeletion[];
  list: Parameters<typeof MoreButton>[0]["list"];
  onSearch: (
    participantIds: string[],
  ) => Promise<{ found: { participantId: string; deletedAt: Date }[]; notFound: string[] }>;
}) {
  return (
    <details className="mt-2 rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        Deleted coders ({deletions.length}
        {list.hasNextPage ? "+" : ""})
        <span className="ml-2 text-xs font-normal text-muted-foreground">
          delete them from data you downloaded earlier too
        </span>
      </summary>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-1.5 font-medium">Session</th>
            <th className="p-1.5 font-medium">Coder id</th>
            <th className="p-1.5 font-medium">Participant id</th>
            <th className="p-1.5 font-medium">Asked</th>
            <th className="p-1.5 font-medium">Deleted</th>
            <th className="p-1.5 font-medium">By</th>
            <th className="p-1.5 text-right font-medium">Answers</th>
          </tr>
        </thead>
        <tbody>
          {deletions.map((d) => (
            <tr key={d.id} className="border-b last:border-0">
              <td className="p-1.5">#{d.sessionId}</td>
              <td className="p-1.5 font-mono text-xs">{d.coder ?? "–"}</td>
              <td className="p-1.5 font-mono text-xs" title={d.participantIdHash ?? undefined}>
                {d.participantId ?? (d.participantIdHash ? `hash ${d.participantIdHash.slice(0, 10)}…` : "–")}
              </td>
              <td className="p-1.5 whitespace-nowrap text-muted-foreground">
                {d.requestedAt ? formatWhen(d.requestedAt) : "–"}
              </td>
              <td className="p-1.5 whitespace-nowrap">{formatWhen(d.deletedAt)}</td>
              <td className="p-1.5 text-muted-foreground">{d.deletedBy ?? "–"}</td>
              <td className="p-1.5 text-right tabular-nums">{d.answers}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <MoreButton list={list} />
      <DeletionSearch onSearch={onSearch} />
    </details>
  );
}

/** Pasted participant ids (from the panel): which were deleted, and when. */
function DeletionSearch({ onSearch }: { onSearch: Parameters<typeof DeletionLog>[0]["onSearch"] }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof onSearch>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ids = splitIds(text);
  const search = () =>
    onSearch(ids).then(setResult, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  return (
    <div className="mt-3 flex flex-col gap-2 border-t pt-3">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Search by participant ids (one per line), e.g. from the panel
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-xs" />
      </label>
      <div>
        <Button size="xs" variant="outline" disabled={ids.length === 0} onClick={() => void search()}>
          Search
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {result && (
        <div className="text-xs">
          {result.found.map((f) => (
            <p key={`${f.participantId}-${String(f.deletedAt)}`}>
              <span className="font-mono">{f.participantId}</span>: deleted {formatWhen(f.deletedAt)}
            </p>
          ))}
          {result.notFound.length > 0 && (
            <p className="text-muted-foreground">Not in the log: {result.notFound.join(", ")}</p>
          )}
        </div>
      )}
    </div>
  );
}

const splitIds = (text: string) =>
  text
    .split(/[\n,]/)
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * Finds coders by name, email address, participant id, pseudo-ID or coder
 * id (one per line), for deleting their data: each coder with all their
 * sessions (also a coder who signs in without any).
 */
export function DeleteByIdDialog({
  open,
  names,
  onClose,
  onFound,
}: {
  open: boolean;
  names: CoderNames;
  onClose: () => void;
  onFound: (target: DeletionTarget) => void;
}) {
  const [text, setText] = useState("");
  const wanted = splitIds(text).map((w) => w.toLowerCase());
  const isWanted = (known: (string | null | undefined)[]) => known.some((k) => k && wanted.includes(k.toLowerCase()));
  const matches = names
    .all()
    .filter((c) => isWanted([c.coder, c.name, c.email, c.participantId, c.pseudoId]))
    .map((c) => c.coder);
  const sessions = matches.reduce((n, id) => n + (names.get(id)?.sessions ?? 0), 0);
  const found = matches.map((id) => names.label(id));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete a coder&apos;s data</DialogTitle>
          <DialogDescription>
            For instance when a coder withdraws. Give their name, email address, participant id, pseudo-ID or coder id,
            one per line.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"P12345\nname@example.org"}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">
          {wanted.length === 0
            ? "A coder can have several sessions (e.g. on two devices): all are found."
            : found.length === 0
              ? "No coder of this study is found by these."
              : `Found: ${found.join(", ")} (${sessions} session${sessions === 1 ? "" : "s"})`}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={found.length === 0}
            onClick={() => {
              onFound(deletionTarget({ coders: matches }, matches, names));
              setText("");
            }}
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Deletes `target` for good once confirmed (`ConfirmDeleteDialog`); `onClose` after deleting, or on Cancel. */
export function DeleteDataDialog({
  client,
  target,
  onClose,
}: {
  client: ResearcherApi;
  target: DeletionTarget | null;
  onClose: () => void;
}) {
  const { remove } = useCoderDeletionMutations(client);
  return (
    <ConfirmDeleteDialog
      target={target}
      busy={remove.isPending}
      error={remove.error?.message ?? null}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      onConfirm={(kept) => target && remove.mutate({ ...target.select, ...kept }, { onSuccess: onClose })}
    />
  );
}

/**
 * The last step before deleting coders' data for good. Where a coder who
 * joined by the link is among them, it asks what the deletion log keeps of their
 * participant ids (the ids, or only their hashes), and needs an answer;
 * the participant ids it knows are listed with a copy button, to pass on
 * to the panel.
 */
export function ConfirmDeleteDialog({
  target,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  target: DeletionTarget | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (kept: { participantIds?: ParticipantIdsKept }) => void;
}) {
  const [kept, setKept] = useState<ParticipantIdsKept | null>(null);
  const asks = target?.byLink ?? false;
  const close = () => {
    setKept(null);
    onClose();
  };
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            Delete {target && target.names.length === 1 ? `${target.names[0]}'s` : "these coders'"} data?
          </DialogTitle>
          <DialogDescription>This can&apos;t be undone.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-sm">
          {target && target.names.length > 1 && <p className="font-medium">{target.names.join(", ")}</p>}
          <p>
            Deletes the coder and all their answers from AnnoTinder, also answers that were reset. Copies you downloaded
            before are not affected: delete those yourself. The deletion is logged (Deleted coders, below, and
            deleted_coders.csv in the download) with the session id and coder id, so you can.
          </p>
          {target?.signedIn ? (
            <p className="text-muted-foreground">
              The coder leaves the study with their name and email address, and their units, deployed and in the draft,
              have no coder until you divide them again (I assign them). The email address can be added again
              afterwards: a new coder.
            </p>
          ) : (
            <p className="text-muted-foreground">
              Units they coded can be handed out again where the distribution needs more codings.
            </p>
          )}
          {asks && <ParticipantIdsChoice ids={target?.participantIds ?? []} kept={kept} onChange={setKept} />}
          {error && <p className="text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy || (asks && kept === null)}
            onClick={() => onConfirm(asks && kept ? { participantIds: kept } : {})}
          >
            Delete for good
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the deletion log keeps of the participant ids, and the ids to pass on to the panel. */
function ParticipantIdsChoice({
  ids,
  kept,
  onChange,
}: {
  ids: string[];
  kept: ParticipantIdsKept | null;
  onChange: (kept: ParticipantIdsKept) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <fieldset className="flex flex-col gap-1.5 rounded-md border p-2.5">
      <legend className="px-1 text-xs font-semibold">The deletion log keeps their participant ids</legend>
      <label className="flex items-start gap-2">
        <input type="radio" name="kept" checked={kept === "keep"} onChange={() => onChange("keep")} />
        <span>As they are, to pass on to the panel</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="radio" name="kept" checked={kept === "hash"} onChange={() => onChange("hash")} />
        <span>
          Only their hash (SHA-256): the log names nobody, and pasting the ids into its search still finds them
        </span>
      </label>
      {ids.length > 0 && (
        <div className="flex items-start gap-2 pt-1">
          <code className="flex-1 text-xs break-all">{ids.join(", ")}</code>
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="gap-1"
            onClick={() => void navigator.clipboard?.writeText(ids.join("\n")).then(() => setCopied(true))}
          >
            <Copy className="h-3 w-3" /> {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
