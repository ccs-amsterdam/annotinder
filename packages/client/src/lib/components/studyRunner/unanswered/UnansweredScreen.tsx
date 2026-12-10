import { ListTodo } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Unanswered } from "../../../studyManager/types";
import { UnansweredPlaces } from "./UnansweredPlaces";
import { SHOW_UNANSWERED_HELP } from "./unansweredText";

interface UnansweredScreenProps {
  unanswered: Unanswered;
  onShow: () => void;
  onFinish: () => void;
  onBack: () => void;
}

/** The coder reached the end with questions or units unanswered: show them, or finish anyway. */
export function UnansweredScreen({ unanswered, onShow, onFinish, onBack }: UnansweredScreenProps) {
  return (
    <div className="flex h-full min-h-[300px] items-center justify-center p-6">
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-border bg-card p-6 text-center shadow-lg">
        <div className="rounded-full bg-primary/10 p-3 text-primary">
          <ListTodo className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-semibold text-foreground">Not everything is answered yet</h3>
        <UnansweredPlaces places={unanswered.places} />
        <p className="text-sm text-muted-foreground">{SHOW_UNANSWERED_HELP}</p>
        <div className="flex w-full flex-col gap-2 pt-1">
          <Button onClick={onShow}>Show unanswered</Button>
          <Button variant="outline" onClick={onFinish}>
            Finish anyway
          </Button>
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back
          </Button>
        </div>
      </div>
    </div>
  );
}
