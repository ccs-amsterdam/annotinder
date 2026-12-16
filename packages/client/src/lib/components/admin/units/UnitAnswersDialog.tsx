import { useMemo } from "react";
import {
  TEST_SET,
  loopLayouts,
  unitLoops,
  type DesignItem,
  type UnitLayout,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDesignVersionQuery, useDesignVersionsQuery } from "../../../admin/queries";
import { checkableQuestions } from "../unitLoop/helpers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AnswerKeyDialog, type CheckedQuestion } from "./AnswerKeyDialog";

/** The answer kinds the Units page writes: the right answers of check and practice units. */
export type AnswerKind = "check" | "practice";

interface AnswerLoop {
  questions: CheckedQuestion[];
  layout: UnitLayout;
}

/**
 * The unit block whose questions the Units page's right answers are for
 * (the design's latest version): the first that checks this kind, with
 * the questions it checks and their columns. Undefined while loading, null
 * when none.
 */
function useAnswerLoop(client: ResearcherApi, kind: AnswerKind): AnswerLoop | null | undefined {
  const versions = useDesignVersionsQuery(client).data;
  const latest = useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data;
  return useMemo(() => {
    if (!versions) return undefined;
    if (versions.length > 0 && !latest) return undefined;
    const loops = unitLoops(latest?.items ?? []).map(({ loop }) => {
      const checked = (kind === "check" ? loop.units?.checkAnswers : loop.units?.practiceAnswers)?.questions ?? [];
      const questions = checkableQuestions(loop.children as DesignItem[]).flatMap((q) => {
        const column = checked.find((c) => c.question === q.name)?.answer;
        return column ? [{ ...q, column }] : [];
      });
      return { questions, layout: loopLayouts(loop.children)[0] ?? { template: "" } };
    });
    return loops.find((l) => l.questions.length > 0) ?? null;
  }, [versions, latest, kind]);
}

/**
 * "Right answers…" in a check or practice unit's menu on the Units page:
 * the answer-key dialog of the unit block's questions, from this unit on.
 */
export function UnitAnswersDialog({
  client,
  kind,
  unitId,
  onClose,
}: {
  client: ResearcherApi;
  kind: AnswerKind;
  unitId: number;
  onClose: () => void;
}) {
  const loop = useAnswerLoop(client, kind);
  if (loop === undefined) return null;
  if (loop === null)
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Right answers</DialogTitle>
            <DialogDescription>
              No unit block checks the answers on {kind} units yet: choose the questions it checks, and the columns
              of their right answers, in the unit block first.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button onClick={onClose}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  return (
    <AnswerKeyDialog
      client={client}
      group={TEST_SET}
      set={kind}
      what={kind}
      questions={loop.questions}
      layout={loop.layout}
      startUnit={unitId}
      onClose={onClose}
    />
  );
}
