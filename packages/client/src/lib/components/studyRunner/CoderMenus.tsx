import { offersContinue, type CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";
import { ContinueMenu } from "./ContinueMenu";
import { coderIdentity } from "./userMenu/coderIdentity";
import type { WayBack } from "./userMenu/StopForNowDialog";
import { UserMenu } from "./userMenu/UserMenu";

/**
 * The coder's menus at the right of the top bar: continuing on another
 * device (a coder who joined by a link) and the User menu. On every screen
 * of a session, also when the study is closed for the coder.
 */
export function CoderMenus({
  snapshot,
  manager,
  coderApi,
  preview,
}: {
  snapshot: StudyManagerSnapshot;
  manager: StudyManager;
  coderApi: CoderApi;
  preview?: boolean;
}) {
  const wayBack = wayBackOf(snapshot, coderApi, preview);
  return (
    <>
      {wayBack?.signIn === false && <ContinueMenu coderApi={wayBack.continueApi} />}
      <UserMenu
        identity={coderIdentity(snapshot)}
        wayBack={wayBack}
        onStopForGood={() => manager.quit()}
        waitingForConnection={snapshot.retrying}
        deadline={snapshot.deadline}
      />
    </>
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
