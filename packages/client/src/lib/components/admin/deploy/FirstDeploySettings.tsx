import { ReopenSetting, type ReopenLabels } from "../session/ReopenSetting";

/** The first deploy's words for "When coders finish": the choice that fits the study's coders is recommended. */
function firstDeployLabels(crowd: boolean): ReopenLabels {
  const recommended = (fits: boolean, text: string) =>
    fits ? `Recommended because this study uses ${crowd ? "crowd" : "expert"} coders. ${text}` : text;
  return {
    legend: "When coders finish a study, should they lose access?",
    keep: "No",
    keepText: recommended(
      !crowd,
      "They can review their previous answers, and you can add more units for them to code.",
    ),
    close: "Yes, after",
    closeText: recommended(crowd, "This protects their privacy if someone else has access to their device."),
  };
}

/** What the first deploy asks: whether coders lose access when they finish. */
export function FirstDeploySettings({
  crowd,
  reopenMinutes,
  onReopenMinutesChange,
}: {
  /** The study's coders are a crowd (else expert coders). */
  crowd: boolean;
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
        labels={firstDeployLabels(crowd)}
      />
      <p className="text-xs text-muted-foreground">You can change this later in the study&apos;s Settings.</p>
    </section>
  );
}
