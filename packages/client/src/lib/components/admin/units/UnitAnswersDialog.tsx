import { useMemo } from "react";
import {
  TEST_SET,
  answerColumn,
  feedbackColumn,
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
import { AnswerKeyDialog, type AnswerKeyQuestion } from "./AnswerKeyDialog";

/** The answer kinds the Units page writes: gold answers and practice answers with their messages. */
export type AnswerKind = "gold" | "practice";

interface AnswerLoop {
  questions: AnswerKeyQuestion[];
  layout: UnitLayout;
}

/**
 * The unit block whose questions the Units page's right answers are for
 * (the design's latest version): the first that checks this kind, with
 * the questions it checks; else the first with questions that can be
 * checked, with all of them. Undefined while loading, null when none.
 */
function useAnswerLoop(client: ResearcherApi, kind: AnswerKind): AnswerLoop | null | undefined {
  const versions = useDesignVersionsQuery(client).data;
  const latest = useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data;
  return useMemo(() => {
    if (!versions) return undefined;
    if (versions.length > 0 && !latest) return undefined;
    const loops = unitLoops(latest?.items ?? []).map(({ loop }) => {
      const checkable = checkableQuestions(loop.children as DesignItem[]);
      const checked = (kind === "gold" ? loop.units?.goldCheck : loop.units?.practiceCheck)?.questions ?? [];
      return {
        checkable,
        checked: checkable.filter((q) => checked.includes(q.name)),
        layout: loopLayouts(loop.children)[0] ?? { template: "" },
      };
    });
    const checking = loops.find((l) => l.checked.length > 0);
    if (checking) return { questions: checking.checked, layout: checking.layout };
    const any = loops.find((l) => l.checkable.length > 0);
    return any ? { questions: any.checkable, layout: any.layout } : null;
  }, [versions, latest, kind]);
}

/**
 * "Right answers…" in a gold or practice unit's menu on the Units page:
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
              The design has no unit block with questions that can be checked (choices, numbers or swipe). Add one in
              the design first.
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
      column={answerColumn}
      messageColumn={kind === "practice" ? feedbackColumn : undefined}
      layout={loop.layout}
      startUnit={unitId}
      onClose={onClose}
    />
  );
}
