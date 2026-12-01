import { forEachItem, itemLists, loopKey } from "@annotinder/contracts";

// What changed between two designs (the live one and the draft), for an
// assistant: by item, without the item lists inside them (each child is
// compared on its own). Questions, experiments and end items are known by
// their name, unit loops by their id, branches by their label or place.
// The web client's DeployPanel has a richer diff (client lib/design/diff.ts).

/** The parts of a design the diff looks at, as get_design gives them. */
export interface DiffableDesign {
  items: unknown[];
  session?: unknown;
  public?: unknown;
  units?: unknown;
}

export interface DesignDiff {
  added: string[];
  removed: string[];
  /** Same item, other settings (text, options, condition, ...). */
  changed: string[];
  /** Same item, now in another branch or loop (or out of one). */
  moved: string[];
  /** Lists of items ("top", or e.g. "unit loop main/children") whose items are in another order. */
  reordered: string[];
  /** The Study entry: who codes and the URL parameters. */
  sessionChanged: boolean;
  publicChanged: boolean;
  unitFieldsChanged: boolean;
}

interface Entry {
  /** Where it is: the key of the item it is in, and the list. */
  parent: string;
  /** Its place among its siblings. */
  index: number;
  /** The item without its item lists. */
  own: string;
}

/** An item's key: what the diff reports it as. */
function keyOf(item: Record<string, unknown>, path: (string | number)[]): string {
  if (item.type === "unit_loop") return `unit loop ${loopKey(item) || path.join(".")}`;
  if (typeof item.name === "string" && item.name) return `${String(item.type ?? "item")} ${item.name}`;
  if (item.type === "branch" && typeof item.label === "string" && item.label) return `branch "${item.label}"`;
  return `${String(item.type ?? "item")} at ${path.join(".")}`;
}

/** Stable JSON: keys sorted, so the order of keys isn't a change. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

function entries(items: unknown[]): Map<string, Entry> {
  const found = new Map<string, Entry>();
  const parents = new Map<string, string>([["", "top"]]);
  forEachItem<Record<string, unknown>>(items, (item, path) => {
    const key = keyOf(item, path);
    const at = path.at(-1) as number;
    const parentPath = path.slice(0, -2).join(".");
    const parent = `${parents.get(parentPath) ?? parentPath}${path.length > 1 ? `/${String(path.at(-2))}` : ""}`;
    parents.set(path.join("."), key);
    const own = { ...item };
    for (const { key: list } of itemLists(item)) delete own[list];
    found.set(key, { parent, index: at, own: stable(own) });
  });
  return found;
}

export function diffDesigns(live: DiffableDesign, draft: DiffableDesign): DesignDiff {
  const before = entries(live.items);
  const after = entries(draft.items);
  const diff: DesignDiff = {
    added: [],
    removed: [],
    changed: [],
    moved: [],
    reordered: [],
    sessionChanged: stable(live.session ?? null) !== stable(draft.session ?? null),
    publicChanged: stable(live.public ?? null) !== stable(draft.public ?? null),
    unitFieldsChanged: stable(live.units ?? null) !== stable(draft.units ?? null),
  };
  for (const [key, entry] of after) {
    const old = before.get(key);
    if (!old) diff.added.push(key);
    else {
      if (old.own !== entry.own) diff.changed.push(key);
      if (old.parent !== entry.parent) diff.moved.push(key);
    }
  }
  for (const key of before.keys()) if (!after.has(key)) diff.removed.push(key);
  // Order: the items in both, in the same list, by place
  const order = (from: Map<string, Entry>, other: Map<string, Entry>) => {
    const lists = new Map<string, [string, number][]>();
    for (const [key, entry] of from)
      if (other.get(key)?.parent === entry.parent)
        lists.set(entry.parent, [...(lists.get(entry.parent) ?? []), [key, entry.index]]);
    return new Map(
      [...lists].map(([list, keys]) => [
        list,
        keys
          .sort((a, b) => a[1] - b[1])
          .map(([k]) => k)
          .join(),
      ]),
    );
  };
  const was = order(before, after);
  for (const [list, keys] of order(after, before)) if (was.get(list) !== keys) diff.reordered.push(list);
  return diff;
}
