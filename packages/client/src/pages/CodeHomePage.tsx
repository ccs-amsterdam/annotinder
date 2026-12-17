import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabList } from "@/components/ui/tab-list";
import { coderLoginUrl } from "../lib/session/coderSession";
import { loadStudies, type StudyEntry } from "../lib/session/studies";
import { StudySection } from "./codeHome/StudyCard";
import { TeamSettingsTab } from "./codeHome/TeamSettingsTab";
import { TeamStudiesTab } from "./codeHome/TeamStudiesTab";
import { useTeam } from "./codeHome/useTeam";

const TABS = ["team", "crowd", "settings"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS: Record<Tab, string> = { team: "Team studies", crowd: "Crowd studies", settings: "Team settings" };

/**
 * The coder section's home (`/code`), in tabs: a team's studies, for a
 * coder who signed in (on any device; also ones they haven't joined yet),
 * with their researchers and a way to leave; the crowd studies this
 * browser took part in, to continue them; and the team settings (who may
 * see the coder's name and address, the researchers they know). Also how
 * to start a study: from the link a researcher gives you; and logging in,
 * for a team's studies.
 */
export function CodeHomePage({
  apiUrl,
  dev = false,
  canLogIn = false,
}: {
  apiUrl: string;
  dev?: boolean;
  /** The server has a login and nobody is logged in. */
  canLogIn?: boolean;
}) {
  const [studies, setStudies] = useState<StudyEntry[] | null>(null);
  const [chosen, setTab] = useState<Tab | null>(null);
  const team = useTeam(apiUrl);
  useEffect(() => {
    let live = true;
    void loadStudies(apiUrl).then((s) => live && setStudies(s));
    return () => {
      live = false;
    };
  }, [apiUrl]);

  // At first the team studies, if there are any; else the crowd studies of this device
  const hasTeam = !!team.overview?.studies.length || !!studies?.some((e) => e.study.kind === "team");
  const tab = chosen ?? (hasTeam ? "team" : "crowd");

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <h1 className="font-heading mb-4 text-2xl font-bold tracking-tight">Code</h1>
      <TabList
        label="Your studies"
        tabs={team.overview ? TABS : TABS.filter((t) => t !== "settings")}
        tab={tab}
        labels={TAB_LABELS}
        onChange={setTab}
      />
      {studies === null ? (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Looking for your studies…
        </p>
      ) : tab === "team" ? (
        <TeamStudiesTab entries={studies.filter((e) => e.study.kind === "team")} team={team} />
      ) : tab === "crowd" ? (
        <StudySection
          title="Studies you took part in anonymously on this device"
          entries={studies.filter((e) => e.study.kind === "crowd")}
          empty="No crowd studies on this device."
        />
      ) : (
        <TeamSettingsTab team={team} />
      )}
      <div className="mt-6 rounded-xl border border-dashed border-border bg-card p-6 text-center">
        <Link2 className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-3 font-medium">Start from a link</p>
        <p className="mt-1 text-sm text-muted-foreground">
          You take part in a study through the link its researcher gave you. Open that link to begin; the studies you
          started in this browser show up here.
        </p>
      </div>
      {canLogIn && <LogInCard />}
      {dev && (
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Development server:{" "}
          <Link
            to="/code/$deployment"
            // The demo study's public id (the server's seed.ts)
            params={{ deployment: "demostudy001" }}
            search={{ link: "demo-secret" }}
            className="underline"
          >
            try the demo study
          </Link>
        </p>
      )}
    </main>
  );
}

/** For a team's coder: logs in and comes back here, where their team studies are listed. */
function LogInCard() {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">Coding in a team? Log in to see your team studies.</p>
      <Button type="button" variant="outline" onClick={() => window.location.assign(coderLoginUrl())}>
        Log in
      </Button>
    </div>
  );
}
