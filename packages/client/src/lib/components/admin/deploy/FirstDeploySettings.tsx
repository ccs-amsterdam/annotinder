import { ReopenSetting, type ReopenLabels } from "../session/ReopenSetting";

/** The first deploy's words for "When coders finish": the choice that fits who the coders are is recommended. */
function firstDeployLabels(byLink: boolean): ReopenLabels {
  const why = byLink ? "coders come by the link, without signing in" : "coders sign in";
  const recommended = (fits: boolean, text: string) => (fits ? `Recommended because ${why}. ${text}` : text);
  return {
    legend: "When coders finish a study, should they lose access?",
    keep: "No",
    keepText: recommended(
      !byLink,
      "They can review their previous answers, and you can add more units for them to code.",
    ),
    close: "Yes, after",
    closeText: recommended(byLink, "This protects their privacy if someone else has access to their device."),
  };
}

/** What the first deploy asks: whether coders lose access when they finish. */
export function FirstDeploySettings({
  byLink,
  reopenMinutes,
  onReopenMinutesChange,
}: {
  /** A crowd: coders come by the link, without signing in (a team signs in). */
  byLink: boolean;
  reopenMinutes: number | null;
  onReopenMinutesChange: (minutes: number | null) => void;
}) {
  return (
    <section className="space-y-3 rounded-md border border-border p-3">
      <p className="font-semibold text-foreground">Important settings to consider before deploying</p>
      <ReopenSetting
        value={reopenMinutes}
        onChange={onReopenMinutesChange}
        name="first-deploy-reopen"
        labels={firstDeployLabels(byLink)}
      />
      <p className="text-xs text-muted-foreground">You can change this later in the study&apos;s Settings.</p>
    </section>
  );
}
