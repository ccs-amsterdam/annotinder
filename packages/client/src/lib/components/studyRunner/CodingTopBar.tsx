import { offersContinue, type CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";
import { CodingNav } from "../CodingNav";
import { CodingProgress } from "../codingNav/CodingProgress";
import { UnsavedNotice } from "./ConnectionNotices";
import { ContinueMenu } from "./ContinueMenu";
import { UnansweredMenu } from "./unanswered/UnansweredMenu";
import { coderIdentity } from "./userMenu/coderIdentity";
import type { WayBack } from "./userMenu/StopForNowDialog";
import { UserMenu } from "./userMenu/UserMenu";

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
  const wayBack = wayBackOf(snapshot, coderApi, preview);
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
        {wayBack?.signIn === false && <ContinueMenu coderApi={wayBack.continueApi} />}
        <UserMenu
          identity={coderIdentity(snapshot)}
          wayBack={wayBack}
          onStopForGood={() => manager.quit()}
          waitingForConnection={snapshot.retrying}
        />
      </div>
    </header>
  );
}

/**
 * How the session's coder gets back in: a coder who signs in does so on any
 * device; a coder who joined by a link has a continue link. Neither in a preview.
 */
function wayBackOf(snapshot: StudyManagerSnapshot, coderApi: CoderApi, preview?: boolean): WayBack {
  if (preview) return null;
  if (snapshot.signIn === "required") return { signIn: true };
  return offersContinue(coderApi) ? { signIn: false, continueApi: coderApi } : null;
}
