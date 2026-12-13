import { AlertTriangle } from "lucide-react";
import type { DeployErrorLine, FixPage } from "../../../admin/deployErrors";
import { pageLabel } from "../../../admin/tabs";
import { Button } from "@/components/ui/button";

/** What keeps the study from being deployed: a sentence each, with the way to the page that fixes it. */
export function DeployErrors({
  lines,
  onOpen,
}: {
  lines: readonly DeployErrorLine[];
  onOpen: (page: FixPage) => void;
}) {
  return (
    <section
      aria-label="Before deploying"
      className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
    >
      <h2 className="flex items-center gap-1.5 font-medium">
        <AlertTriangle className="h-4 w-4 text-destructive" /> Fix this before deploying
      </h2>
      <ul className="flex flex-col gap-1.5">
        {lines.map((line, i) => (
          <li key={i}>
            {line.text}{" "}
            <Button variant="link" className="h-auto p-0" onClick={() => onOpen(line.page)}>
              Open {pageLabel(line.page)}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
