import { NEW_GROUP_SET } from "../../../../admin/divideUnits";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/ui/select-class";

/** A crowd's group set to make groups in: one there is, or a new one with its name. */
export function GroupSetChoice({
  groupSets,
  chosen,
  onChosenChange,
  newName,
  onNewNameChange,
}: {
  groupSets: readonly string[];
  chosen: string;
  onChosenChange: (name: string) => void;
  newName: string;
  onNewNameChange: (name: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 text-xs">
      <label className="flex flex-col gap-1 font-semibold">
        Group set
        <select
          className={`${selectClass} font-mono font-normal`}
          value={chosen}
          onChange={(e) => onChosenChange(e.target.value)}
        >
          {groupSets.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={NEW_GROUP_SET}>A new group set…</option>
        </select>
      </label>
      {chosen === NEW_GROUP_SET && (
        <label className="flex flex-col gap-1 font-semibold">
          Its name (as in $coder.groups.name)
          <Input
            className="h-8 w-48 font-mono text-xs font-normal"
            value={newName}
            onChange={(e) => onNewNameChange(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
