import { useState } from "react";
import {
  API_KEY_LIFETIMES,
  API_SCOPES,
  type ApiKeyCreated,
  type ApiKeyWrite,
  type ApiScope,
} from "@annotinder/contracts";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { useCopied } from "../links/useCopied";
import { ScopeChecks, StudyPicker, type StudyChoice } from "./KeyFields";
import { selectClass } from "@/components/ui/select-class";

/**
 * A dialog to make an API key: label, scopes, studies and expiry; then the
 * new key, shown once, to copy. `onCreate` makes the key, or throws.
 */
export function NewKeyDialog({
  studies,
  onCreate,
  onClose,
}: {
  studies: readonly StudyChoice[];
  onCreate: (body: ApiKeyWrite) => Promise<ApiKeyCreated>;
  onClose: () => void;
}) {
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        {created ? (
          <CreatedKey created={created} onClose={onClose} />
        ) : (
          <NewKeyForm
            studies={studies}
            onCreate={async (body) => setCreated(await onCreate(body))}
            onCancel={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The form: label, scopes, studies and expiry. */
function NewKeyForm({
  studies,
  onCreate,
  onCancel,
}: {
  studies: readonly StudyChoice[];
  onCreate: (body: ApiKeyWrite) => Promise<void>;
  onCancel: () => void;
}) {
  const [label, setLabel] = useState("");
  // The usual script: reading studies and their data
  const [scopes, setScopes] = useState<ApiScope[]>(["studies:read", "results:read"]);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [expiresInDays, setExpiresInDays] = useState<ApiKeyWrite["expiresInDays"]>(90);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    const body = { label: label.trim() || "API key", scopes, expiresInDays };
    setError(null);
    setBusy(true);
    try {
      await onCreate(chosen ? { ...body, studies: chosen } : body);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>New API key</DialogTitle>
        <DialogDescription>
          For scripts (R, Python) and other systems. It acts as you, within what you allow here.
        </DialogDescription>
      </DialogHeader>
      <label className="flex flex-col gap-1 text-xs font-medium">
        Label
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What is it for? e.g. laptop R scripts"
        />
      </label>
      <ScopeChecks options={API_SCOPES} value={scopes} onChange={setScopes} />
      <StudyPicker studies={studies} value={chosen} onChange={setChosen} />
      <ExpirySelect value={expiresInDays} onChange={setExpiresInDays} />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={() => void create()} disabled={busy || scopes.length === 0 || chosen?.length === 0}>
          Create key
        </Button>
      </DialogFooter>
    </>
  );
}

/** When the key expires: one of the lifetimes, or never. */
function ExpirySelect({
  value,
  onChange,
}: {
  value: ApiKeyWrite["expiresInDays"];
  onChange: (days: ApiKeyWrite["expiresInDays"]) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs font-medium">
      Expires
      <select
        className={selectClass}
        value={value ?? "never"}
        onChange={(e) => onChange(e.target.value === "never" ? null : (Number(e.target.value) as 30 | 90 | 365))}
      >
        {API_KEY_LIFETIMES.map((days) => (
          <option key={days} value={days}>
            in {days} days
          </option>
        ))}
        <option value="never">never (until revoked)</option>
      </select>
    </label>
  );
}

/** The new key, once, with a copy button. */
function CreatedKey({ created, onClose }: { created: ApiKeyCreated; onClose: () => void }) {
  const { copied, copy } = useCopied();
  return (
    <>
      <DialogHeader>
        <DialogTitle>Your new API key</DialogTitle>
        <DialogDescription>Copy it now: it won't be shown again.</DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-3">
        <code className="flex-1 text-xs break-all">{created.key}</code>
        <Button variant="outline" size="sm" onClick={() => void copy(created.key)}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </>
  );
}
