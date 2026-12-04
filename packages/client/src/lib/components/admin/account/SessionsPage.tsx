import type { MeResponse } from "@annotinder/contracts";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { HelpButton } from "../../../help/HelpButton";
import { AccountActivity } from "./AccountActivity";
import { ApiKeysSection } from "./ApiKeysSection";
import { LoginSessions } from "./LoginSessions";
import { TwoFactorNote } from "./TwoFactorNote";
import { lacksSecondFactor, logIn } from "./login";

/**
 * Sessions and API keys (`/research/sessions`, from the account menu): the
 * browsers the user is logged in on, their API keys and their recent
 * account activity, on one page, as the lab's Authentication standard asks
 * (docs/security.md "The sessions page").
 */
export function SessionsPage({
  client,
  me,
  onBack,
}: {
  client: ResearcherApi;
  me: MeResponse | null;
  onBack: () => void;
}) {
  const secondFactorNote = lacksSecondFactor(me) ? (
    <TwoFactorNote me={me} onLogIn={() => logIn(client, { fresh: true })} />
  ) : null;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="h-4 w-4" /> All studies
        </Button>
        <h1 className="flex items-center gap-1.5 text-2xl font-bold tracking-tight">
          Sessions and API keys{" "}
          <HelpButton topic="accounts#sessions-and-api-keys" label="Help: sessions and API keys" />
        </h1>
      </div>
      <LoginSessions client={client} accountUrl={me?.accountUrl ?? null} />
      <ApiKeysSection client={client} secondFactorNote={secondFactorNote} />
      <AccountActivity client={client} />
    </div>
  );
}
