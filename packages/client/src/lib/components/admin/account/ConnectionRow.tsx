import { useState } from "react";
import type { Connection } from "@annotinder/contracts";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useConnectionTagsMutation } from "../../../admin/queries";

/** One connection: who (name and address when visible, else the user id), shared studies, and the user's tags. */
export function ConnectionRow({ client, connection }: { client: ResearcherApi; connection: Connection }) {
  const save = useConnectionTagsMutation(client);
  const [draft, setDraft] = useState("");
  const { userId, name, email, studies, researcher, tags } = connection;
  const setTags = (next: string[]) => save.mutate({ userId, tags: next });
  const add = () => {
    const tag = draft.trim();
    setDraft("");
    if (tag && !tags.includes(tag)) setTags([...tags, tag]);
  };

  return (
    <li className="flex flex-col gap-1.5 px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{name ?? email ?? `User ${userId}`}</span>
        {name && email && <span className="text-sm text-muted-foreground">{email}</span>}
        {researcher && <span className="text-xs text-muted-foreground">researcher</span>}
        <span className="ml-auto text-xs text-muted-foreground">
          {studies} {studies === 1 ? "study" : "studies"} together
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs"
          >
            {t}
            <button
              type="button"
              aria-label={`Remove tag ${t}`}
              className="cursor-pointer text-muted-foreground hover:text-foreground"
              onClick={() => setTags(tags.filter((x) => x !== t))}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <Input
          className="h-7 w-32 text-xs"
          placeholder="Add tag"
          aria-label={`Add a tag for ${name ?? email ?? `user ${userId}`}`}
          maxLength={40}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
          onBlur={add}
        />
      </div>
    </li>
  );
}
