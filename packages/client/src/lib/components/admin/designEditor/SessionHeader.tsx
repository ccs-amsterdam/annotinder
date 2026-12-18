import { sessionItem, type SessionItem } from "@annotinder/contracts";
import { HelpButton } from "../../../help/HelpButton";
import { getItemKey } from "../designTree/utils";
import type { DesignDraft } from "./useDesignDraft";
import { withSessionTitle } from "../../../design/itemSettings";

/**
 * Above the item tree: the public title (what coders see as the study's
 * name), edited in place. The design keeps it apart from its items
 * (`public`); the rest of the Study entry (the display, a crowd's URL
 * parameters) opens from the tree's Start row.
 */
export function SessionHeader({ draft, readOnly }: { draft: DesignDraft; readOnly: boolean }) {
  const session = sessionItem(draft.items) as (SessionItem & { _key?: string }) | null;
  if (!session) return null;
  const key = getItemKey(session as never);
  return (
    <div className="flex flex-col gap-1.5 border-b border-border/60 px-2 pb-2">
      <div className="flex items-center gap-1">
        <input
          aria-label="Title shown to coders"
          className="font-heading min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-base font-semibold placeholder:font-normal placeholder:text-muted-foreground/70 hover:border-input focus:border-input focus:ring-1 focus:ring-ring focus:outline-none disabled:hover:border-transparent"
          placeholder="Title shown to coders…"
          maxLength={200}
          disabled={readOnly}
          value={session.public?.title ?? ""}
          onChange={(e) => draft.update(key, withSessionTitle(session, e.target.value))}
        />
        <HelpButton label="About the title">
          What coders see as the study&apos;s name: on their list of studies and while coding. The study&apos;s own name
          stays private, so it can say what the study is about.
        </HelpButton>
      </div>
    </div>
  );
}
