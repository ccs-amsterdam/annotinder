import { useState, type ReactNode } from "react";
import { ROLE_COLUMNS, TEST_SET, type RoleColumn } from "@annotinder/contracts";
import { ChevronDown, Columns3, FlaskConical, Plus, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ROLE_LABELS } from "../../../admin/setKinds";

const CREATE_INFO: Record<RoleColumn, string> = {
  coder_set: "Give each coder a set of units (on the Coders page).",
  part_set: "Split the units into parts of the study, e.g. pre and post.",
  test_set: "Make units everyone codes, practice and check units: those with the most coders.",
};

/** "Create special set…": which role column to make (each opens its tooling), or sets from a column of the units. */
export function CreateSetMenu({
  disabled,
  onCreate,
  onFromColumn,
}: {
  disabled: boolean;
  onCreate: (column: RoleColumn) => void;
  onFromColumn: () => void;
}) {
  const [open, setOpen] = useState(false);
  const item = (key: string, title: ReactNode, info: string, icon: ReactNode, choose: () => void) => (
    <button
      key={key}
      type="button"
      role="menuitem"
      onClick={() => {
        setOpen(false);
        choose();
      }}
      className="flex w-full items-start gap-2.5 rounded-md p-2 text-left hover:bg-muted"
    >
      <span className="mt-0.5 text-primary">{icon}</span>
      <span>
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{info}</span>
      </span>
    </button>
  );
  const roleItem = (column: RoleColumn) =>
    item(
      column,
      <>
        {ROLE_LABELS[column]} <span className="font-mono text-xs font-normal text-muted-foreground">{column}</span>
      </>,
      CREATE_INFO[column],
      column === TEST_SET ? <FlaskConical className="h-4 w-4" /> : <Tags className="h-4 w-4" />,
      () => onCreate(column),
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5" disabled={disabled}>
          <Plus className="h-3.5 w-3.5" />
          Create special set…
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-1.5" role="menu">
        {ROLE_COLUMNS.map(roleItem)}
        {item(
          "from-column",
          "From a column",
          "Each value of a column of the units becomes a set: who codes a unit, its parts or its groups.",
          <Columns3 className="h-4 w-4" />,
          onFromColumn,
        )}
      </PopoverContent>
    </Popover>
  );
}
