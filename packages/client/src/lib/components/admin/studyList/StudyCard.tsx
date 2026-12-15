import type { StudyResponse } from "@annotinder/contracts";
import { Archive, Calendar, Copy, Trash2, UserCheck, Users } from "lucide-react";
import { KIND_LABELS } from "../../../admin/studyKind";
import { listActions } from "../../lists/listAction";
import { RowMenu } from "../../lists/RowMenu";
import { useRowMenu } from "../../lists/useRowMenu";

const created = (study: StudyResponse) =>
  study.created
    ? new Date(study.created).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "Recently";

/**
 * A study in the list: its name, who its coders are (a team or a crowd),
 * when it was made, archived or not; opens it, with its menu (copying
 * it, deleting it), by its "⋯" button or a right-click.
 */
export function StudyCard({
  study,
  onOpen,
  onCopy,
  onDelete,
}: {
  study: StudyResponse;
  onOpen: () => void;
  /** Null: the user can't make studies. */
  onCopy: (() => void) | null;
  onDelete: () => void;
}) {
  const { rowProps, menu } = useRowMenu();
  const actions = listActions([
    onCopy && { label: "Copy…", icon: Copy, onSelect: onCopy },
    { label: "Delete…", icon: Trash2, destructive: true, onSelect: onDelete },
  ]);
  const KindIcon = study.kind === "team" ? UserCheck : Users;
  return (
    <div
      {...rowProps}
      role="link"
      aria-label={`Open ${study.name}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
        else rowProps.onKeyDown(e);
      }}
      className="group relative flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-wood/50 hover:bg-wood/5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="line-clamp-2 text-base font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
          {study.name}
        </h3>
        <div className="-mt-1 -mr-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          <RowMenu label={`Actions for ${study.name}`} actions={actions} {...menu} />
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <KindIcon className="h-3.5 w-3.5" /> {KIND_LABELS[study.kind].label}
        </span>
        <Calendar className="ml-2 h-3.5 w-3.5" />
        <span>{created(study)}</span>
        {study.archived && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-medium">
            <Archive className="h-3 w-3" /> Archived
          </span>
        )}
      </div>
    </div>
  );
}
