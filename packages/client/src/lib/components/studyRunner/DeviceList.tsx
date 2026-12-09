import type { SessionDevice } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { deviceName } from "./continueMenuText";

/** "This study is open on N devices", with Remove for each other device: shown when there is more than this one. */
export function DeviceList({ devices, onRemove }: { devices: SessionDevice[]; onRemove: (id: number) => void }) {
  if (devices.length < 2) return null;
  return (
    <div className="space-y-1.5 border-t border-border pt-2">
      <p className="text-xs font-medium">This study is open on {devices.length} devices</p>
      <ul className="space-y-1">
        {devices.map((device) => (
          <li key={device.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0">
              {deviceName(device)}
              {device.deviceType && <span className="text-muted-foreground"> · {device.deviceType}</span>}
            </span>
            {device.current ? (
              <span className="shrink-0 text-muted-foreground">this device</span>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 text-xs"
                onClick={() => onRemove(device.id)}
              >
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
