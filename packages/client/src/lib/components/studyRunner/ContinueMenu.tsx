import { useEffect, useState } from "react";
import { Loader2, MonitorSmartphone } from "lucide-react";
import type { SessionDevice } from "@annotinder/contracts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { CoderApi, ContinueApi } from "../../api/httpCoderApi";
import { useMenuKeys } from "../../keyboard/hooks";
import { continueUrl } from "../../session/coderSession";
import { ContinueLinkPanel } from "./ContinueLinkPanel";
import { DeviceList } from "./DeviceList";

type Api = CoderApi & ContinueApi;

/** "Continue on another device": the session's continue link, and the devices it is on (a crowd's). */
export function ContinueMenu({ coderApi }: { coderApi: Api }) {
  const [isOpen, setIsOpen] = useState(false);
  useMenuKeys(isOpen);
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-bar-foreground transition-colors hover:bg-bar-foreground/15"
          title="Continue on another device"
          aria-label="Continue on another device"
        >
          <MonitorSmartphone className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 p-3 shadow-lg">
        <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          Continue on another device
        </h4>
        <ContinueMenuBody coderApi={coderApi} />
      </PopoverContent>
    </Popover>
  );
}

/** The menu's content, loaded each time it opens. */
function ContinueMenuBody({ coderApi }: { coderApi: Api }) {
  const [token, setToken] = useState<string | null>(null);
  const [devices, setDevices] = useState<SessionDevice[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([coderApi.getContinueLink(), coderApi.listDevices()])
      .then(([link, listed]) => {
        if (cancelled) return;
        setToken(link.token);
        setDevices(listed);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      });
    return () => {
      cancelled = true;
    };
  }, [coderApi]);

  const run = (action: () => Promise<void>) => action().catch((err: unknown) => setError(messageOf(err)));
  const newLink = () => run(async () => setToken((await coderApi.newContinueLink()).token));
  const remove = (id: number) =>
    run(async () => {
      await coderApi.removeDevice(id);
      setDevices((current) => current.filter((device) => device.id !== id));
    });

  if (error) return <p className="text-xs text-destructive">{error}</p>;
  if (token === null) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />;
  return (
    <>
      <ContinueLinkPanel url={continueUrl(token)} onNewLink={newLink} />
      <DeviceList devices={devices} onRemove={remove} />
    </>
  );
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
