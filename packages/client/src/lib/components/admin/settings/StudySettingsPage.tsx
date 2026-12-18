import type { ReactNode } from "react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { TabList } from "@/components/ui/tab-list";
import { TeamSettings } from "../overview/TeamSettings";
import { KeySettings } from "../overview/KeySettings";
import { ContactSection } from "./ContactSection";
import { SettingsSummary } from "./SettingsSummary";
import { SecurityForm, SessionSettingsForm, StudyBasicsForm, WithStudy } from "./StudyForms";
import { StudyDeletion, StudyExport } from "./StudyExportDelete";
import { SETTINGS_TABS, useSettingsTab } from "./settingsTab";

/**
 * The study's Settings page (docs/client.md §7), in tabs:
 * - Study: its name and archived; the other settings in a line each, with
 *   the way to their tab (and who the coders are, which can't change);
 *   exporting and deleting the study;
 * - Access: who has access, the contact person coders see, and what
 *   sensitive actions need;
 * - Coder sessions: the time limits and panel return links;
 * - API and MCP keys: what scripts and AI assistants may do here.
 * Each part saves on its own. Other pages open it on a tab (`setSettingsTab`).
 */
export function StudySettingsPage({ client, onDeleted }: { client: ResearcherApi; onDeleted?: () => void }) {
  const [tab, setTab] = useSettingsTab();
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <TabList label="Settings" tabs={SETTINGS_TABS} tab={tab} onChange={setTab} />
      <WithStudy client={client}>
        {(study) => {
          switch (tab) {
            case "Study":
              return (
                <>
                  <Card title="Study">
                    <StudyBasicsForm key={study.id} client={client} study={study} />
                  </Card>
                  <Card title="Settings" subtitle="">
                    <SettingsSummary client={client} study={study} onOpen={setTab} />
                  </Card>
                  <div className="flex max-w-md flex-col gap-4">
                    <StudyExport client={client} />
                    <StudyDeletion client={client} study={study} onDeleted={onDeleted} />
                  </div>
                </>
              );
            case "Access":
              return (
                <>
                  <Card title="Who has access" subtitle="People who can see and work on this study">
                    <TeamSettings client={client} />
                  </Card>
                  <Card title="Contact person" subtitle="Whom coders can turn to">
                    <ContactSection key={study.id} client={client} study={study} />
                  </Card>
                  <div className="max-w-md">
                    <SecurityForm key={study.id} client={client} study={study} />
                  </div>
                </>
              );
            case "Coder sessions":
              return <SessionSettingsForm key={study.id} client={client} study={study} />;
            case "API and MCP keys":
              return (
                <Card title="API and MCP keys" subtitle="What scripts and AI assistants may do in this study">
                  <KeySettings client={client} />
                </Card>
              );
          }
        }}
      </WithStudy>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <header className="mb-3">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </header>
      {children}
    </section>
  );
}
