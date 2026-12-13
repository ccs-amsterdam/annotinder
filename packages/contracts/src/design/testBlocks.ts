// For tests: designs written as a list of items, in the format's blocks.

/** Items as blocks: each run of coder items (not the Study entry, not a unit loop) in a coder block of its own. */
export function inBlocks<T>(items: readonly T[]): T[] {
  const out: T[] = [];
  let block: { type: "coder_block"; children: T[] } | null = null;
  for (const item of items) {
    const type = (item as { type?: unknown } | null)?.type;
    if (type === "session" || type === "unit_loop" || type === "coder_block") {
      out.push(item);
      block = null;
    } else {
      if (!block) {
        block = { type: "coder_block", children: [] };
        out.push(block as T);
      }
      block.children.push(item);
    }
  }
  return out;
}
