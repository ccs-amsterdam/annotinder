import { useState } from "react";
import type { MeResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  Settings,
  ShieldAlert,
  Sun,
  Trash2,
  UserCircle,
  Users,
} from "lucide-react";
import { useTheme } from "../../../context/theme";
import { httpsUrl } from "../../../admin/format";
import { DeleteAccountDialog } from "./DeleteAccountDialog";
import { TwoFactorNote } from "./TwoFactorNote";
import { StepUpTimer } from "./StepUpTimer";
import { lacksSecondFactor, logIn } from "./login";
import { afterLogout } from "./afterLogout";

/**
 * The user menu of the top bar: who is logged in (their name, else their
 * email address), a link to their account settings at the login provider
 * (password, second factor, other devices), the Sessions and API keys page
 * (`onOpenSessions`), light or dark mode, logging in or out, and deleting
 * the account. A login without a second factor shows an orange shield, and
 * the menu says what it is needed for and links to the login provider's
 * page to set one up (`TwoFactorNote`). After a login that confirmed it's
 * them, how long sensitive actions still work (`StepUpTimer`). `me` null:
 * not logged in (`canLogIn`: the server has a login). `dev`: a development
 * server without login, where everyone is the development user.
 * `onRefresh`: ask who is logged in again (the menu opened).
 */
export function AccountMenu({
  client,
  me,
  dev = false,
  canLogIn = false,
  onLoggedOut,
  onOpenSessions,
  onOpenConnections,
  onRefresh,
}: {
  client: ResearcherApi;
  me: MeResponse | null;
  dev?: boolean;
  canLogIn?: boolean;
  onLoggedOut?: () => void;
  onOpenSessions?: () => void;
  onOpenConnections?: () => void;
  onRefresh?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const signedIn = !!me && !dev;
  const [theme, setTheme] = useTheme();
  const noSecondFactor = lacksSecondFactor(me, dev);
  const accountSettings = me && !dev ? httpsUrl(me.accountUrl) : null;

  async function logOut() {
    afterLogout(await client.logout(), onLoggedOut);
  }

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o && me) onRefresh?.();
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs" aria-label="Account and settings">
            {noSecondFactor && <ShieldAlert className="h-4 w-4 text-ember" aria-label="No second factor" role="img" />}
            <UserCircle className="h-5 w-5" />
            <span className="hidden max-w-48 truncate sm:inline">{me ? (me.name ?? me.email) : "Not logged in"}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-1.5">
          <div className="px-2 py-1.5 text-xs">
            {me ? (
              <>
                {me.name && <div className="truncate font-semibold">{me.name}</div>}
                <div className={me.name ? "truncate text-muted-foreground" : "truncate font-semibold"}>{me.email}</div>
                <div className="text-muted-foreground">
                  {{ user: "User", researcher: "Researcher", admin: "Admin" }[me.role]}
                </div>
                {dev && <div className="text-muted-foreground">Development server: no login</div>}
                {!dev && <StepUpTimer freshUntil={me.stepUp.until} />}
              </>
            ) : (
              <div className="text-muted-foreground">Not logged in</div>
            )}
          </div>
          {noSecondFactor && <TwoFactorNote me={me} onLogIn={() => logIn(client, { fresh: true })} />}
          <div className="my-1 border-t border-border" />
          <div className="flex items-center justify-between px-2 py-1 text-xs">
            Theme
            <div className="flex gap-0.5 rounded-md border border-border p-0.5">
              {(["light", "dark"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTheme(t)}
                  aria-pressed={theme === t}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 ${theme === t ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {t === "light" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {t === "light" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </div>
          <div className="my-1 border-t border-border" />
          {accountSettings && (
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2" asChild>
              <a href={accountSettings} target="_blank" rel="noreferrer">
                <Settings className="h-4 w-4" /> Account settings <ExternalLink className="ml-auto h-3 w-3" />
              </a>
            </Button>
          )}
          {me && onOpenSessions && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-2"
              onClick={() => {
                setOpen(false);
                onOpenSessions();
              }}
            >
              <KeyRound className="h-4 w-4" /> Sessions and API keys
            </Button>
          )}
          {me && onOpenConnections && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-2"
              onClick={() => {
                setOpen(false);
                onOpenConnections();
              }}
            >
              <Users className="h-4 w-4" /> Connections
            </Button>
          )}
          {signedIn && (
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2" onClick={logOut}>
              <LogOut className="h-4 w-4" /> Log out
            </Button>
          )}
          {signedIn && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-2 text-destructive hover:text-destructive"
              onClick={() => setDeleting(true)}
            >
              <Trash2 className="h-4 w-4" /> Delete account
            </Button>
          )}
          {!me && canLogIn && (
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2" onClick={() => logIn(client)}>
              <LogIn className="h-4 w-4" /> Log in
            </Button>
          )}
        </PopoverContent>
      </Popover>
      {deleting && (
        <DeleteAccountDialog
          whose="own"
          load={() => client.getAccountDeletion()}
          remove={(confirm) => client.deleteAccount(confirm)}
          // The account and its login session are gone: the start page, as nobody
          onDeleted={() => window.location.assign("/")}
          onClose={() => setDeleting(false)}
        />
      )}
    </>
  );
}
