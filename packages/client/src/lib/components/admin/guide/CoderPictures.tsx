import { useState } from "react";
import type { SessionDevice } from "@annotinder/contracts";
import { SessionEnd } from "../../SessionEnd";
import { ContinueLinkPanel } from "../../studyRunner/ContinueLinkPanel";
import { DeviceList } from "../../studyRunner/DeviceList";

// What a coder who joined by the link sees, drawn for the guide: the continue link on
// another device, and the end of the study.

const noop = () => {};
const asyncNoop = async () => {};

const DEVICES: SessionDevice[] = [
  { id: 1, deviceType: "desktop", browser: "Firefox", os: "Windows", created: new Date(), current: true },
  { id: 2, deviceType: "mobile", browser: "Safari", os: "iOS", created: new Date(), current: false },
];

/** The coding screen's "Continue on another device", opened. */
export function ContinuePicture() {
  return (
    <div className="mx-auto w-80 space-y-3 rounded-lg border border-border bg-popover p-3 shadow-lg">
      <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        Continue on another device
      </h4>
      <ContinueLinkPanel url="https://annotinder.example/?continue=k3T9xQ2v" onNewLink={asyncNoop} />
      <DeviceList devices={DEVICES} onRemove={noop} />
    </div>
  );
}

/** The end of the study for a coder who joined by the link, who can change their answers for three hours. */
export function FinishedPicture() {
  const [until] = useState(() => new Date(Date.now() + 3 * 60 * 60 * 1000));
  return <SessionEnd ending={null} reopen={{ until }} onReopen={asyncNoop} />;
}
