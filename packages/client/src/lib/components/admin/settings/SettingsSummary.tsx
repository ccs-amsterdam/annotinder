import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyUsersQuery } from "../../../admin/queries";
import { useRedirectSettings } from "./studyFields";
import { finishText, reopenText, securityText } from "./settingsText";
import type { SettingsTab } from "./settingsTab";

/** Who the coders are: a team or a crowd, fixed when the study was made. */
export function CodersKind({ study }: { study: Pick<StudyResponse, "kind"> }) {
  return (
    <span data-guide="who-codes">
      <span className="font-medium">{study.kind} mode.</span>{" "}
      <span className="text-muted-foreground">
        This setting cannot be changed. You can create a copy of the study that uses {study.kind === "team" ? "crowd" : "team"} mode.
      </span>
    </span>
  );
}

/**
 * The Settings page's Study tab: the study's other settings in a line each,
 * with the way to the tab that changes them (docs/client.md §7). Who the
 * coders are can't change.
 */
export function SettingsSummary({
  client,
  study,
  onOpen,
}: {
  client: ResearcherApi;
  study: StudyResponse;
  onOpen: (tab: SettingsTab) => void;
}) {
  const people = useStudyUsersQuery(client);
  const contact = people.data?.find((u) => u.userId === study.contactUserId);
  const links = useRedirectSettings(client, study);
  const linksSet = links.filter((l) => study.redirectUrls?.[l]?.trim()).length;
  return (
    <dl className="flex flex-col divide-y divide-border text-sm">
      <Row label="Coders">
        <CodersKind study={study} />
      </Row>
      <Row label="Access" tab="Access" onOpen={onOpen}>
        {people.data
          ? `${people.data.length} ${people.data.length === 1 ? "person has" : "people have"} access`
          : "Only the study's admins see who has access"}
        {contact && (
          <>
            {" "}
            · contact person {contact.name ?? contact.email}
            {study.kind === "crowd" && !study.showContact && " (not shown to coders)"}
          </>
        )}
      </Row>
      <Row label="Security" tab="Access" onOpen={onOpen}>
        {capitalize(securityText(study.security))}
      </Row>
      <Row label="Coder sessions" tab="Coder sessions" onOpen={onOpen}>
        Time to finish: {finishText(study)}. When coders finish, {reopenText(study.reopenMinutes)}.
        {links.length > 0 && ` Panel return links: ${linksSet} of ${links.length} set.`}
      </Row>
    </dl>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** One setting: its name, what it is, and a button to the tab that changes it (none: it can't change). */
function Row({
  label,
  tab,
  onOpen,
  children,
}: {
  label: string;
  tab?: SettingsTab;
  onOpen?: (tab: SettingsTab) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
      <dt className="w-28 shrink-0 text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
      {tab && onOpen && (
        <button
          type="button"
          onClick={() => onOpen(tab)}
          className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary hover:underline"
        >
          Change
          <span className="sr-only"> {label.toLowerCase()}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
