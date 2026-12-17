import { useEffect, useRef, useState } from "react";
import type { JoinCheck, JoinRequest, StudyResearcher } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { accountRequest } from "../../api/httpCoderApi";
import { SessionNotice } from "./SessionNotice";

/** The study's preview in the researcher pages. */
export const previewUrl = (studyId: number) => `/research/studies/${studyId}/preview`;

/**
 * Joining a team's study (docs/coder-identity.md §5): the study, its
 * researchers, and what joining shares. Nothing is stored before Join;
 * Not now goes back to the coder's home. A researcher of the study may
 * join as a coder or preview it instead. `onJoined` gets the link to code
 * on (null: no link takes coders yet); `onProblem` gets a refusal of the
 * check (a link that doesn't work, signing in first).
 */
export function JoinScreen({
  apiUrl,
  request,
  onJoined,
  onProblem,
}: {
  apiUrl: string;
  request: JoinRequest;
  onJoined: (link: string | null) => void;
  onProblem?: (err: unknown) => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const check = useJoinCheck(apiUrl, request, onProblem ?? ((err) => setFailed(messageOf(err))));
  const [joining, setJoining] = useState(false);
  if (!check)
    return <SessionNotice title={failed ? "This study can't be opened" : "Opening the study…"}>{failed}</SessionNotice>;

  const join = () => {
    setJoining(true);
    accountRequest(apiUrl, "join", request).then(
      ({ link }) => onJoined(link),
      (err: unknown) => {
        setJoining(false);
        setFailed(messageOf(err));
      },
    );
  };
  const researcher = check.researcherOf;
  return (
    <SessionNotice
      title={researcher !== null ? "You're a researcher on this study" : (check.title ?? "Join this study")}
    >
      {researcher !== null && check.title && <p className="font-medium text-foreground">{check.title}</p>}
      <ResearcherList researchers={check.researchers} />
      <p>To join, you and the researchers will see each other&apos;s name and email address.</p>
      {failed && <p className="text-destructive">{failed}</p>}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button type="button" disabled={joining} onClick={join}>
          {researcher !== null ? "Join as a coder" : "Join"}
        </Button>
        {researcher !== null ? (
          <Button type="button" variant="outline" onClick={() => window.location.assign(previewUrl(researcher))}>
            Preview
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => window.location.assign("/code")}>
            Not now
          </Button>
        )}
      </div>
    </SessionNotice>
  );
}

function useJoinCheck(apiUrl: string, request: JoinRequest, onProblem?: (err: unknown) => void): JoinCheck | null {
  const [check, setCheck] = useState<JoinCheck | null>(null);
  const problem = useRef(onProblem);
  const { deployment, link, token } = request;
  useEffect(() => {
    accountRequest(apiUrl, "checkJoin", { deployment, link, token }).then(setCheck, (err: unknown) =>
      problem.current?.(err),
    );
  }, [apiUrl, deployment, link, token]);
  return check;
}

/** The study's researchers: name, address, the contact person, and studies done together. */
function ResearcherList({ researchers }: { researchers: StudyResearcher[] }) {
  if (researchers.length === 0) return null;
  return (
    <ul className="flex w-full flex-col gap-1 text-left">
      {researchers.map((r) => (
        <li key={r.email} className="rounded-md border border-border px-3 py-1.5">
          <span className="font-medium text-foreground">{r.name ?? r.email}</span>
          {r.name && <span className="ml-1.5">{r.email}</span>}
          {(r.contact || r.studies > 0) && (
            <span className="block text-xs">
              {[r.contact && "Contact person", r.studies > 0 && together(r.studies)].filter(Boolean).join(" · ")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

const together = (n: number) => `${n} team ${n === 1 ? "study" : "studies"} together`;
