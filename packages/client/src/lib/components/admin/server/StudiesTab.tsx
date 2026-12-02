import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ServerApi } from "../../../api/serverApi";
import { formatWhen } from "../../../admin/format";
import { useConfirm } from "../../../hooks/useConfirm";
import { useInvalidate } from "./shared";
import { Table, ErrorLine } from "./ui";

// The server admin's Studies and Log pages: every study (suspend, owner), and the log of admin actions.

export function StudiesTab({ server }: { server: ServerApi }) {
  const studies = useQuery({ queryKey: ["admin", "server", "studies"], queryFn: () => server.listStudies() });
  const invalidate = useInvalidate();
  const confirm = useConfirm();
  const [moving, setMoving] = useState<{ id: number; owner: string } | null>(null);
  const update = useMutation({
    mutationFn: (v: { id: number; body: Parameters<ServerApi["updateStudy"]>[1] }) => server.updateStudy(v.id, v.body),
    onSuccess: invalidate,
  });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        What each study holds, not its data. A suspended study takes no coders and can&apos;t be changed; its
        researchers can still read and delete its data.
      </p>
      <ErrorLine error={update.error} />
      <Table head={["Study", "Owner", "Units", "Coders", "Answers", "Created", ""]}>
        {(studies.data ?? []).map((j) => (
          <tr key={j.id} className="border-b last:border-0">
            <td className="p-2">
              #{j.id} {j.name}
              {j.archived && <span className="ml-1.5 text-xs text-muted-foreground">archived</span>}
              {j.suspendedAt && <span className="ml-1.5 text-xs text-destructive">suspended</span>}
            </td>
            <td className="p-2">
              <button
                type="button"
                className="cursor-pointer text-left underline decoration-dotted underline-offset-2"
                title="Move to another researcher"
                onClick={() => setMoving({ id: j.id, owner: j.owner ?? "" })}
              >
                {j.owner ?? "–"}
              </button>
            </td>
            <td className="p-2 tabular-nums">{j.units.toLocaleString()}</td>
            <td className="p-2 tabular-nums">{j.coders.toLocaleString()}</td>
            <td className="p-2 tabular-nums">{j.answers.toLocaleString()}</td>
            <td className="p-2 whitespace-nowrap text-muted-foreground">{formatWhen(j.created)}</td>
            <td className="p-2 text-right">
              <Button
                size="xs"
                variant={j.suspendedAt ? "outline" : "ghost"}
                onClick={async () => {
                  const suspend = {
                    title: `Suspend study #${j.id}?`,
                    text: "Coders are refused, and its researchers can't change it.",
                    confirmLabel: "Suspend",
                    destructive: true,
                  };
                  if (j.suspendedAt || (await confirm(suspend)))
                    update.mutate({ id: j.id, body: { suspended: !j.suspendedAt } });
                }}
              >
                {j.suspendedAt ? "Resume" : "Suspend"}
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      {moving && (
        <OwnerDialog
          owner={moving.owner}
          onCancel={() => setMoving(null)}
          onMove={(owner) => {
            setMoving(null);
            update.mutate({ id: moving.id, body: { owner } });
          }}
        />
      )}
    </div>
  );
}

/** Asks for a study's new owner. */
function OwnerDialog({
  owner,
  onCancel,
  onMove,
}: {
  owner: string;
  onCancel: () => void;
  onMove: (owner: string) => void;
}) {
  const [email, setEmail] = useState(owner);
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent showCloseButton={false} className="max-w-md" aria-describedby={undefined}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (email.trim()) onMove(email.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>Move to another researcher</DialogTitle>
          </DialogHeader>
          <label className="flex flex-col gap-1 text-sm">
            New owner (a researcher&apos;s email):
            <Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={!email.trim()}>
              Move
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LogTab({ server }: { server: ServerApi }) {
  const log = useQuery({ queryKey: ["admin", "server", "log"], queryFn: () => server.listLog() });
  return (
    <Table head={["When", "Admin", "Action", "On", "Details"]}>
      {(log.data ?? []).map((e, i) => (
        <tr key={i} className="border-b align-top last:border-0">
          <td className="p-2 whitespace-nowrap text-muted-foreground">{formatWhen(e.at)}</td>
          <td className="p-2">{e.admin}</td>
          <td className="p-2">{e.action}</td>
          <td className="p-2">{e.target}</td>
          <td className="p-2 font-mono text-[11px] break-all text-muted-foreground">
            {Object.keys(e.details).length ? JSON.stringify(e.details) : ""}
          </td>
        </tr>
      ))}
    </Table>
  );
}
