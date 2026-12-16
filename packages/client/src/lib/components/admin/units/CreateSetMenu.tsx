import { useState, type ReactNode } from "react";
import { CODER_SET, PART_SET, TEST_SET } from "@annotinder/contracts";
import { ChevronDown, Columns3, FlaskConical, Plus, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ROLE_LABELS } from "../../../admin/setKinds";
import { DIVIDE_TITLES, type DivideTarget } from "../../../admin/divideUnits";

/** "Create special set…": the dialog that divides units (over coders, groups or parts), test units, or sets from a column of the units. */
export function CreateSetMenu({
  disabled,
  crowd,
  onDivide,
  onTestSet,
  onFromColumn,
}: {
  disabled: boolean;
  /** A crowd's study: groups instead of coders. */
  crowd: boolean;
  onDivide: (target: DivideTarget) => void;
  onTestSet: () => void;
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
  const named = (title: string, column: string) => (
    <>
      {title} <span className="font-mono text-xs font-normal text-muted-foreground">{column}</span>
    </>
  );
  const tags = <Tags className="h-4 w-4" />;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button data-guide="create-set" size="sm" variant="outline" className="gap-1.5" disabled={disabled}>
          <Plus className="h-3.5 w-3.5" />
          Create special set…
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-1.5" role="menu">
        {crowd
          ? item("groups", DIVIDE_TITLES.groups, "Divide the units over the groups of a group set.", tags, () =>
              onDivide("groups"),
            )
          : item("coders", named(DIVIDE_TITLES.coders, CODER_SET), "Give each coder their units.", tags, () =>
              onDivide("coders"),
            )}
        {item(
          "parts",
          named(DIVIDE_TITLES.parts, PART_SET),
          "Divide the units into parts of the study, e.g. pre and post.",
          tags,
          () => onDivide("parts"),
        )}
        {item(
          "test",
          named(ROLE_LABELS.test_set, TEST_SET),
          "Make units everyone codes, practice and check units: those with the most coders.",
          <FlaskConical className="h-4 w-4" />,
          onTestSet,
        )}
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
