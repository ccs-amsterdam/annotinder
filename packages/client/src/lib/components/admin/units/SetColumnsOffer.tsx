import { Columns3, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * After an upload: the file's columns named like a set column (`coder_set`,
 * `part_set`, `test_set`, a group set of the study). They are data like any
 * other: the researcher can make the sets from them.
 */
export function SetColumnsOffer({
  fields,
  onMake,
  onDismiss,
}: {
  fields: string[];
  onMake: (field: string) => void;
  onDismiss: () => void;
}) {
  if (fields.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
      <span>
        The file has {fields.length === 1 ? "a column" : "columns"} named like sets.{" "}
        {fields.length === 1 ? "It is" : "They are"} uploaded as data; make the sets from{" "}
        {fields.length === 1 ? "it" : "them"}?
      </span>
      {fields.map((field) => (
        <Button key={field} size="sm" variant="outline" className="gap-1.5" onClick={() => onMake(field)}>
          <Columns3 className="h-3.5 w-3.5" /> Make sets from <span className="font-mono">{field}</span>
        </Button>
      ))}
      <Button size="icon-sm" variant="ghost" aria-label="Not now" className="ml-auto" onClick={onDismiss}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
