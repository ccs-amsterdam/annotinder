import { useMemo } from "react";
import type { VariableValue } from "@annotinder/contracts";
import { HttpCoderApi, type CoderApi } from "../../api/httpCoderApi";
import { useBaseKeys } from "../../keyboard/hooks";
import type { StudyManager } from "../../studyManager/StudyManager";
import { useStudyManager } from "../../studyManager/useStudyManager";
import { SessionEnd } from "../SessionEnd";
import { historyKey, useBrowserHistory } from "./browserHistory";
import {
  useCodingDisplay,
  useDocumentTitle,
  useLeaveWarning,
  useNavDirection,
  useNewUnitsCheck,
  usePracticeFlash,
  type NavDirection,
} from "./hooks";
import { QuestionScreen, type CodingMoves } from "./QuestionScreen";
import { ClosedFrame } from "./ClosedFrame";
import { ClosedNotice } from "./ClosedNotice";
import { LoadingScreen } from "./SessionNotice";
import { SessionErrorScreen } from "./SessionNotices";
import type { CodingScreenProps } from "./types";
import { useCurrentQuestion } from "./useCurrentQuestion";
import { useLiveUpdates } from "./useLiveUpdates";
import { useUnitSlide } from "./useUnitSlide";
import { UnansweredScreen } from "./unanswered/UnansweredScreen";

/**
 * One session's coding screen: by the session's phase the loading screen,
 * an error, the question whether to finish with questions unanswered, the
 * end or the closed screen (in the frame with the User menu), or the
 * current question (`QuestionScreen`).
 */
export function CodingScreen(props: CodingScreenProps) {
  const coderApi = useCoderApi(props);
  const { manager, snapshot } = useStudyManager(coderApi);
  const [navDirection, setNavDirection] = useNavDirection(snapshot.navigation);
  useCodingDisplay(snapshot, coderApi);
  const screenMoves = codingMoves(manager, setNavDirection);
  const history = useBrowserHistory({
    enabled: !props.preview,
    key: historyKey(snapshot),
    onBack: screenMoves.back,
    onForward: screenMoves.forward,
  });
  const moves = { ...screenMoves, ...history };
  // The keys that work whatever the mapping: arrows, Ctrl + arrows, Ctrl + Enter
  useBaseKeys({
    canGoBack: snapshot.navigation.canGoBack,
    canGoForward: snapshot.navigation.canGoForward,
    onBack: moves.back,
    onForward: moves.forward,
  });
  useLeaveWarning(snapshot.unsaved > 0);
  const live = useLiveUpdates(manager, coderApi, snapshot, !props.preview);
  useNewUnitsCheck(manager, snapshot.phase === "finished" && !snapshot.quit && !props.preview && !live);
  useDocumentTitle(snapshot.title);
  const correctFlash = usePracticeFlash(snapshot.practiceRight);
  // A new unit slides in from the side the coder moved to
  const currentUnitId = snapshot.currentUnit?.id ?? snapshot.navigation.currentUnitIndex ?? "none";
  const unitSlide = useUnitSlide(currentUnitId, navDirection);
  const question = useCurrentQuestion(snapshot);

  switch (snapshot.phase) {
    case "loading":
      return <LoadingScreen />;
    case "error":
      return (
        <SessionErrorScreen
          error={snapshot.error}
          errorCode={snapshot.errorCode}
          errorStudyId={snapshot.errorStudyId}
          errorEmail={snapshot.errorEmail}
          errorContactEmail={snapshot.errorContactEmail}
          onRetry={() => void manager.retry()}
          onBackToUnit={snapshot.refusedUnit ? () => void manager.backToRefusedUnit() : undefined}
          onStartNewSession={props.onStartNewSession}
          onCodeAnyway={props.onCodeAnyway}
          onStartAnonymous={props.onStartAnonymous}
          baseUrl={props.baseUrl}
          linkSecret={props.linkSecret}
        />
      );
    case "unanswered":
      return (
        <UnansweredScreen
          unanswered={snapshot.unanswered}
          onShow={() => void manager.showUnanswered()}
          onFinish={() => void manager.finishAnyway()}
          onBack={moves.back}
        />
      );
    case "finished":
      return (
        <ClosedFrame snapshot={snapshot} manager={manager} coderApi={coderApi} preview={props.preview}>
          <SessionEnd
            ending={snapshot.ending}
            quit={snapshot.quit}
            deletion={{
              deletionKey: snapshot.deletionKey,
              requested: snapshot.deletionRequested,
              onLoadKey: () => manager.loadDeletionKey(),
              onRequest: () => manager.requestDeletion(),
            }}
            reopen={snapshot.reopen}
            onReopen={() => manager.reopen()}
            preview={props.preview}
            homeUrl={props.homeUrl}
          />
        </ClosedFrame>
      );
    case "closed":
      if (!snapshot.closed) return <UnexpectedState />;
      return (
        <ClosedFrame
          snapshot={snapshot}
          manager={manager}
          coderApi={coderApi}
          preview={props.preview}
          menus={snapshot.closed.inSession}
        >
          <ClosedNotice
            closed={snapshot.closed}
            ending={snapshot.ending}
            preview={props.preview}
            onCheckAgain={() => void manager.checkAgain()}
          />
        </ClosedFrame>
      );
    case "user_variable":
    case "unit_variable":
      if (!question) return <UnexpectedState />;
      return (
        <QuestionScreen
          question={question}
          snapshot={snapshot}
          manager={manager}
          coderApi={coderApi}
          moves={moves}
          navDirection={navDirection}
          unitSlide={unitSlide}
          correctFlash={correctFlash}
          preview={props.preview}
        />
      );
  }
}

/** The session's API: the same one until what starts the session changes. */
function useCoderApi(props: CodingScreenProps): CoderApi {
  const { baseUrl, linkSecret, urlParams, newSession, useLogin, researcherCodes, anonymousStart, coderApi } = props;
  // By content: a new object with the same params must not restart the session.
  const urlParamsKey = JSON.stringify(urlParams ?? {});
  return useMemo(
    () =>
      coderApi ??
      new HttpCoderApi({
        baseUrl,
        linkSecret,
        urlParams: JSON.parse(urlParamsKey),
        newSession,
        useLogin,
        researcherCodes,
        anonymousStart,
      }),
    [baseUrl, linkSecret, urlParamsKey, newSession, useLogin, researcherCodes, anonymousStart, coderApi],
  );
}

function codingMoves(manager: StudyManager, setNavDirection: (direction: NavDirection) => void): CodingMoves {
  return {
    back: () => {
      setNavDirection("previous");
      void manager.goBack();
    },
    forward: () => {
      setNavDirection("next");
      void manager.goForward();
    },
    answer: (value: VariableValue) => {
      setNavDirection("next");
      manager.answer(value);
    },
  };
}

function UnexpectedState() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <p className="text-sm text-muted-foreground">Unexpected session state.</p>
    </div>
  );
}
