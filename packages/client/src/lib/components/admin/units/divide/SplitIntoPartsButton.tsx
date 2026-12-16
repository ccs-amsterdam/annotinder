import { useState } from "react";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { DivideUnitsDialog } from "./DivideUnitsDialog";

/** A button that opens "Split into parts" (the Units page's dialog) in the design editor. */
export function SplitIntoPartsButton({ client, children }: { client: ResearcherApi; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-8 w-fit" onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && <DivideUnitsDialog client={client} target="parts" onClose={() => setOpen(false)} />}
    </>
  );
}
