import { useState, type ReactNode } from "react";
import type { StudyResponse, StudyWrite, TimeToFinish } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TimeLimitsCard } from "../session/TimeLimitsCard";
import { timeToFinishOf, useRedirectSettings } from "./studyFields";
import { SecurityCard } from "../StudySecurityFields";

// The Settings page's forms (docs/client.md §7): each saves its own part of
// the study (`PUT /study/:id` with the name and that part), at once.

/** The study, once loaded, for a form: keyed by the study, so it starts from what is saved. */
export function WithStudy({
  client,
  children,
}: {
  client: ResearcherApi;
  children: (study: StudyResponse) => ReactNode;
}) {
  const studyQuery = useStudyQuery(client);
  if (studyQuery.isLoading) return <p className="text-sm text-muted-foreground">Loading study...</p>;
  if (!studyQuery.data)
    return <p className="text-sm text-destructive">{studyQuery.error?.message ?? "This study can't be loaded."}</p>;
  return children(studyQuery.data);
}

/** A form's Save button, with whether it saved or why not. */
function SaveRow({ dirty, update }: { dirty: boolean; update: ReturnType<typeof useUpdateStudyMutation> }) {
  return (
    <div className="flex flex-col gap-1">
      <div>
        <Button type="submit" size="sm" disabled={!dirty || update.isPending}>
          {update.isPending ? "Saving..." : "Save"}
        </Button>
      </div>
      {update.isError && <p className="text-sm text-destructive">{update.error.message}</p>}
      {update.isSuccess && !dirty && <p className="text-xs font-medium text-primary">Saved.</p>}
    </div>
  );
}

/** Saves `part` of the study (with its name, which every write has). */
function useSaveStudy(client: ResearcherApi, study: StudyResponse) {
  const update = useUpdateStudyMutation(client);
  const save = (part: Partial<StudyWrite>) => update.mutate({ id: study.id, body: { name: study.name, ...part } });
  return { update, save };
}

/** The study's name, and whether it is archived. */
export function StudyBasicsForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const { update, save } = useSaveStudy(client, study);
  const [name, setName] = useState(study.name);
  const [archived, setArchived] = useState(study.archived);
  const dirty = name !== study.name || archived !== study.archived;
  return (
    <form
      className="flex max-w-md flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save({ name, archived });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-muted-foreground">Study name</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={archived}
          onChange={(e) => setArchived(e.target.checked)}
          className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
        />
        <span>Archived (hide from active coding lists)</span>
      </label>
      <SaveRow dirty={dirty} update={update} />
    </form>
  );
}

/** The redirect URLs that are set, sorted by name. */
const setUrls = (urls: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(urls)
      .filter(([, url]) => url.trim() !== "")
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** Whether two times to finish are the same. */
const sameFinish = (a: TimeToFinish, b: TimeToFinish) =>
  a.finishMinutes === b.finishMinutes && a.finishBy?.getTime() === b.finishBy?.getTime();

/** Coders' sessions: the time limits (the time to finish, keeping finished sessions open) and panel return links. */
export function SessionSettingsForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const { update, save } = useSaveStudy(client, study);
  const [reopenMinutes, setReopenMinutes] = useState(study.reopenMinutes);
  const [finish, setFinish] = useState(() => timeToFinishOf(study));
  const [redirects, setRedirects] = useState<Record<string, string>>(study.redirectUrls ?? {});
  const settingNames = useRedirectSettings(client, study);
  // Compared as saved: without empty URLs, in any key order (the server stores JSONB)
  const redirectsDirty = JSON.stringify(setUrls(redirects)) !== JSON.stringify(setUrls(study.redirectUrls ?? {}));
  const dirty = reopenMinutes !== study.reopenMinutes || !sameFinish(finish, timeToFinishOf(study)) || redirectsDirty;
  return (
    <form
      className="flex max-w-md flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save({ reopenMinutes, ...finish, redirectUrls: setUrls(redirects) });
      }}
    >
      <TimeLimitsCard
        finish={finish}
        onFinishChange={setFinish}
        reopenMinutes={reopenMinutes}
        onReopenChange={setReopenMinutes}
      />
      {settingNames.length > 0 && (
        <fieldset className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 shadow-sm">
          <legend className="flex items-center gap-1 px-1 text-sm font-semibold text-foreground">
            Panel return links
            <HelpButton label="About panel return links">
              “End here” sends coders on to these. They belong to this run (a panel gives each study its own links), not
              to the design, and take effect without deploying. May use $var and $session values.
            </HelpButton>
          </legend>
          {settingNames.map((setting) => (
            <label key={setting} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              <span className="font-mono">{setting}</span>
              <Input
                aria-label={`URL for ${setting}`}
                className="font-mono text-xs"
                placeholder="https://panel.example/return?id=$session.participant_id"
                value={redirects[setting] ?? ""}
                onChange={(e) => setRedirects({ ...redirects, [setting]: e.target.value })}
              />
            </label>
          ))}
        </fieldset>
      )}
      <SaveRow dirty={dirty} update={update} />
    </form>
  );
}

/** What the study's sensitive actions need. */
export function SecurityForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const { update, save } = useSaveStudy(client, study);
  const [security, setSecurity] = useState(study.security);
  const dirty = JSON.stringify(security) !== JSON.stringify(study.security);
  return (
    <form
      className="flex max-w-md flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save({ security });
      }}
    >
      <SecurityCard security={security} onChange={setSecurity}>
        <div className="pt-1">
          <SaveRow dirty={dirty} update={update} />
        </div>
      </SecurityCard>
    </form>
  );
}
