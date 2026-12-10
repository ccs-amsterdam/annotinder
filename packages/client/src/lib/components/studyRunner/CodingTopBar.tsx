import { offersContinue, type CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";
import { CodingNav } from "../CodingNav";
import { CodingProgress } from "../codingNav/CodingProgress";
import { QuitMenu } from "../QuitMenu";
import { CoderSettingsMenu } from "./CoderSettingsMenu";
import { UnsavedNotice } from "./ConnectionNotices";
import { KeyboardMenu } from "./KeyboardMenu";
import { ContinueMenu } from "./ContinueMenu";
import { UnansweredMenu } from "./unanswered/UnansweredMenu";

/**
 * The coding screen's top bar: navigation and progress on the left
 * (`CodingNav`); on the right whether saving waits for a connection, what
 * is left unanswered, and the menus to continue elsewhere, for settings and
 * to stop.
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
  // Expert coders sign in on another device: no continue link
  const canContinue = !preview && snapshot.signIn !== "required" && offersContinue(coderApi);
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
        {canContinue && <ContinueMenu coderApi={coderApi} />}
        <KeyboardMenu />
        <CoderSettingsMenu />
        <QuitMenu
          onQuit={(requestDeletion) => manager.quit(requestDeletion)}
          canContinue={canContinue}
          login={snapshot.login}
          waitingForConnection={snapshot.retrying}
        />
      </div>
    </header>
  );
}
