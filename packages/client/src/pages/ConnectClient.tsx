import type { KnownClient, KnownClientIcon, OAuthRequestInfo } from "@annotinder/contracts";
import { PythonLogo } from "@/components/icons/PythonLogo";
import { RLogo } from "@/components/icons/RLogo";

// Who asks to connect, on the consent page (ConnectPage): a known client
// (the official packages, built into the server) by its name and logo,
// another by who vouches for it.

const ICONS: Record<KnownClientIcon, typeof RLogo> = { r: RLogo, python: PythonLogo };

/** Who the client is, as far as the server knows, and where the browser goes back to. */
export function ClientFacts({ info }: { info: OAuthRequestInfo }) {
  const { known } = info.client;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-border bg-card p-4 text-sm">
      {known ? <KnownClientName known={known} /> : <Publisher info={info} />}
      <dt className="text-muted-foreground">Returns to</dt>
      <dd className="font-medium">{info.client.redirectHost}</dd>
      {!known && <NameCaveat info={info} />}
    </dl>
  );
}

function KnownClientName({ known }: { known: KnownClient }) {
  const Icon = ICONS[known.icon];
  return (
    <>
      <dt className="text-muted-foreground">Application</dt>
      <dd className="flex items-center gap-2 font-medium">
        <Icon className="h-5 w-5" />
        {known.url ? (
          <a href={known.url} target="_blank" rel="noreferrer" className="underline">
            {known.name}
          </a>
        ) : (
          known.name
        )}
      </dd>
    </>
  );
}

function Publisher({ info }: { info: OAuthRequestInfo }) {
  return (
    <>
      <dt className="text-muted-foreground">Published by</dt>
      <dd className="font-medium">{info.client.verifiedHost ?? "unverified (registered by itself)"}</dd>
    </>
  );
}

function NameCaveat({ info }: { info: OAuthRequestInfo }) {
  const who = info.audience === "api" ? "application" : "assistant";
  return (
    <dd className="col-span-2 mt-1 text-xs text-muted-foreground">
      The name is as the {who} states it. Allow it only if you started connecting it here, and it returns to the {who}{" "}
      you use.
    </dd>
  );
}
