import { Check, Copy } from "lucide-react";
import { linkParamPlaceholders, type Ending, type LinkParam, type RecruiterView } from "@annotinder/contracts";
import { codeLinkWithParams } from "../../session/coderSession";
import { useCopied } from "../admin/links/useCopied";
import { Button } from "@/components/ui/button";
import { PageSection } from "./PageSection";

/** The link(s) to hand out, with placeholders for the URL parameters to fill in. */
export function RecruiterLinks({ view, publicId }: { view: RecruiterView; publicId: string }) {
  const placeholders = linkParamPlaceholders(view.params);
  const open = view.links.filter((l) => l.open);
  return (
    <PageSection title={open.length > 1 ? "Links to hand out" : "Link to hand out"}>
      {open.length === 0 ? (
        <p className="text-sm text-muted-foreground">No link takes new participants right now.</p>
      ) : (
        open.map((l) => <CopyableLink key={l.secret} url={codeLinkWithParams(publicId, l.secret, placeholders)} />)
      )}
      {placeholders.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Replace each <span className="font-mono">&lt;…&gt;</span> with the participant&apos;s value, e.g. the
          panel&apos;s participant id. Most panels fill these in themselves from a template.
        </p>
      )}
    </PageSection>
  );
}

function CopyableLink({ url }: { url: string }) {
  const { copied, copy } = useCopied();
  return (
    <div className="flex items-start gap-2 rounded-lg border bg-card p-3">
      <code className="min-w-0 flex-1 text-xs break-all" data-testid="study-link">
        {url}
      </code>
      <Button size="xs" variant="outline" onClick={() => void copy(url)}>
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** What a URL parameter takes, in words. */
function takes(p: LinkParam): string {
  const parts = [p.required ? "required" : p.default !== undefined ? `optional (default ${p.default})` : "optional"];
  if (p.values) parts.push(`one of ${p.values.join(", ")}`);
  if (p.pattern) parts.push(`matching ${p.pattern}`);
  return parts.join("; ");
}

/** The URL parameters a link takes, each with what it is and what it takes. */
export function RecruiterParams({ params }: { params: LinkParam[] }) {
  return (
    <PageSection title="URL parameters">
      <dl className="divide-y divide-border rounded-lg border bg-card px-3 text-sm">
        {params.map((p) => (
          <div key={p.key} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
            <dt className="w-40 shrink-0 font-mono">{p.key}</dt>
            <dd className="min-w-0">
              {p.participantId ? "The participant's id from the panel" : (p.description ?? p.name)}
              <span className="text-muted-foreground"> · {takes(p)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </PageSection>
  );
}

const OUTCOME_LABEL: Record<Ending["outcome"], string> = { complete: "Completed", screenout: "Screened out" };

/** Where each way of ending sends participants. */
export function RecruiterEndings({ endings }: { endings: Ending[] }) {
  const templated = endings.some((e) => e.redirectUrl?.includes("$"));
  return (
    <PageSection title="At the end">
      <dl className="divide-y divide-border rounded-lg border bg-card px-3 text-sm">
        {endings.map((e) => (
          <div key={`${e.outcome} ${e.redirectUrl}`} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
            <dt className="w-40 shrink-0 font-medium">{OUTCOME_LABEL[e.outcome]}</dt>
            <dd className="min-w-0 break-all">
              {e.redirectUrl ?? (
                <span className="text-muted-foreground">Not sent anywhere: they see a closing message</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {templated && (
        <p className="text-xs text-muted-foreground">
          <span className="font-mono">$session.…</span> and <span className="font-mono">$var.…</span> are filled in for
          each participant, e.g. with the participant id from the link.
        </p>
      )}
    </PageSection>
  );
}
