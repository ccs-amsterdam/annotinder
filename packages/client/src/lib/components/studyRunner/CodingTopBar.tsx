import type { CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";
import { CodingNav } from "../CodingNav";
import { CodingProgress } from "../codingNav/CodingProgress";
import { UnsavedNotice } from "./ConnectionNotices";
import { CoderMenus } from "./CoderMenus";
import { UnansweredMenu } from "./unanswered/UnansweredMenu";

/**
 * The coding screen's top bar: navigation and progress on the left
 * (`CodingNav`); on the right whether saving waits for a connection, what
 * is left unanswered, the menu to continue on another device (a coder who
 * joined by a link), and the user menu.
 */
export function CodingTopBar({
  snapshot,
  manager,
  coderApi,
  preview,
  onBack,
  onForward,
}: {
  snapshot: StudyManagerSnapshot;
  manager: StudyManager;
  coderApi: CoderApi;
  preview?: boolean;
  onBack: () => void;
  onForward: () => void;
}) {
  return (
    <header className="relative flex h-11 shrink-0 items-center justify-between border-b border-bar-foreground/10 bg-bar px-3 text-bar-foreground shadow-sm sm:px-4">
      <CodingProgress navigation={snapshot.navigation} />
      <CodingNav
        navigation={snapshot.navigation}
        title={snapshot.title}
        onJumpToPhase={(index) => void manager.jumpToPhase(index)}
        onJumpToUnit={(index) => void manager.jumpToUnit(index)}
        onJumpToQuestion={(index) => void manager.jumpToLoopStep(index)}
        onBack={onBack}
        onForward={onForward}
      />
      <div className="flex shrink-0 items-center gap-1">
        {snapshot.retrying && <UnsavedNotice unsavedUnits={snapshot.unsavedUnits} />}
        <UnansweredMenu
          unanswered={snapshot.unanswered}
          showing={snapshot.showingUnanswered}
          onShow={() => void manager.showUnanswered()}
          onStop={() => manager.stopShowingUnanswered()}
        />
        <CoderMenus snapshot={snapshot} manager={manager} coderApi={coderApi} preview={preview} />
      </div>
    </header>
  );
}
