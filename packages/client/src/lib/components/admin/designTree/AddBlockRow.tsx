import { CornerDownLeft } from "lucide-react";
import { cn } from "cn";
import type { TreePosition } from "../../../design/itemEdit";
import { AddItemMenu } from "./AddItemMenu";
import { useDesignTree } from "./context";
import { Rails, TreeRow } from "./TreeRow";
import { insertableTypesAt } from "./utils";

/**
 * A place among the blocks, on the main line: "Add a block" (the two
 * kinds), at the end always shown, between blocks on hover. While a block
 * is moved, "Move here" where it may go.
 */
export function AddBlockRow({ position, last }: { position: TreePosition; last: boolean }) {
  const tree = useDesignTree();
  if (tree.readOnly || (tree.moving && !tree.canMoveTo(position))) return <Gap />;
  if (tree.moving) return <MoveHereRow position={position} />;
  const option = { position, label: "Add a block", types: insertableTypesAt(tree.items, position), inLoop: false };
  return (
    <TreeRow
      rails={["pass"]}
      className={cn(!last && "h-6 opacity-0 focus-within:opacity-100 hover:opacity-100 has-[[data-open]]:opacity-100")}
    >
      <AddItemMenu
        label={last ? "Add a block" : "Add a block here"}
        options={[option]}
        onAdd={tree.addAt}
        onPreview={tree.setPreview}
      />
    </TreeRow>
  );
}

function MoveHereRow({ position }: { position: TreePosition }) {
  const tree = useDesignTree();
  return (
    <TreeRow rails={["pass"]} className="h-6">
      <button
        type="button"
        onClick={() => tree.moveTo(position)}
        onMouseEnter={() => tree.setPreview([position])}
        onMouseLeave={() => tree.setPreview([])}
        className="flex cursor-pointer items-center gap-1 rounded pl-1 text-xs font-medium text-primary"
      >
        <CornerDownLeft className="h-3.5 w-3.5" />
        Move here
      </button>
    </TreeRow>
  );
}

/** Room between blocks, the main line running through it. */
function Gap() {
  return (
    <div className="flex h-2.5 px-2">
      <Rails rails={["pass"]} />
    </div>
  );
}
