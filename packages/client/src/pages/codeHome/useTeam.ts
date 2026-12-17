import { useCallback, useEffect, useState } from "react";
import type { DetailsShown, TeamOverview } from "@annotinder/contracts";
import { accountRequest } from "../../lib/api/httpCoderApi";

/** What the team tabs show and change; `overview` null: loading, or nobody signed in. */
export interface Team {
  overview: TeamOverview | null;
  leave: (deployment: string, deleteData: boolean) => Promise<void>;
  setDetailsShown: (detailsShown: DetailsShown) => Promise<void>;
}

/** The signed-in coder's team studies, connections and setting (`GET /coder/team`). */
export function useTeam(apiUrl: string): Team {
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const reload = useCallback(
    () => accountRequest(apiUrl, "getTeam").then(setOverview, () => setOverview(null)),
    [apiUrl],
  );
  useEffect(() => void reload(), [reload]);
  const leave = async (deployment: string, deleteData: boolean) => {
    await accountRequest(apiUrl, "leaveTeamStudy", { deleteData }, { deployment });
    await reload();
  };
  const setDetailsShown = async (detailsShown: DetailsShown) => {
    await accountRequest(apiUrl, "putTeamSettings", { detailsShown });
    await reload();
  };
  return { overview, leave, setDetailsShown };
}
