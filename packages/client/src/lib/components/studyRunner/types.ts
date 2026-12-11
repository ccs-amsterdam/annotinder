import type { CoderApi } from "../../api/httpCoderApi";

export interface StudyRunnerProps {
  /** Server URL including the deployment, e.g. `/api/d/k3v9x2m4q7ta` (same origin as the client). */
  baseUrl: string;
  linkSecret?: string;
  /** The page's other query parameters: a panel's participant id and the design's URL parameters (the server stores the ones it needs when the coder starts). */
  urlParams?: Record<string, string>;
  /** A coder who signs in did so with another account: the device follows the login to its session (`x-use-login`). */
  useLogin?: boolean;
  /** The token of a continue link (`?continue=`): redeemed first, so this device joins its session. */
  continueToken?: string;
  /** Called once the continue link was redeemed, e.g. to remove it from the URL. */
  onContinueRedeemed?: () => void;
  preview?: boolean;
  /** Start a new session rather than continue this browser's (e.g. resetting a preview). */
  newSession?: boolean;
  /** The coder's overview of their studies, linked from the end screen. */
  homeUrl?: string;
}

export interface CodingScreenProps extends StudyRunnerProps {
  newSession: boolean;
  onStartNewSession: () => void;
  /** A researcher of the study chose to code on a link without sign-in (`x-researcher-codes`). */
  researcherCodes: boolean;
  onCodeAnyway: () => void;
  /**
   * A signed-in person chose to start on a link without sign-in, anonymously
   * (`x-anonymous-start`). Only the server asks for that choice: an API of
   * its own needs neither.
   */
  anonymousStart?: boolean;
  onStartAnonymous?: () => void;
  /** An API of its own instead of the server's (the guide's sample session, in memory). */
  coderApi?: CoderApi;
}
