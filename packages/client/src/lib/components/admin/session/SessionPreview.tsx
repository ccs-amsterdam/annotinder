import type { ReactNode } from "react";
import { urlParamKey, type SessionItem, type UrlParam } from "@annotinder/contracts";
import type { SessionTab } from "./sessionTab";

/** A link as coders get it (the secret is made when deploying). */
const linkBase = (publicId: string | undefined) =>
  `${typeof window === "undefined" ? "" : window.location.origin}/code/${publicId ?? "<study>"}?link=…`;

/** The URL parameters a link must or may carry, as they look in it. */
const paramPart = (params: UrlParam[]) =>
  params
    .filter((p) => p.default === undefined)
    .map((p) => `&${urlParamKey(p)}=<${p.name}>`)
    .join("");

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 border-b border-border/60 py-1.5 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}

const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs break-all">{children}</code>
);

/**
 * What a part of the Study entry means for coders: what a link must carry
 * (URL parameters), how the coding screen looks (display).
 */
export function SessionPreview({
  item,
  part,
  publicId,
}: {
  item: SessionItem;
  part: SessionTab;
  /** The study's public id (in coder links); undefined until it is known. */
  publicId: string | undefined;
}) {
  const params = item.urlParams ?? [];
  const base = linkBase(publicId) + paramPart(params);
  return (
    <div className="flex flex-col gap-3">
      {part === "urlParams" && <ParamsPreview params={params} base={base} />}
      {part === "display" && <DisplayPreview display={item.display} />}
    </div>
  );
}

function ParamsPreview({ params, base }: { params: UrlParam[]; base: string }) {
  return (
    <div>
      <Row label="A link">
        <Code>{base}</Code>
      </Row>
      {params.length === 0 && <Row label="Parameters">None: links need nothing extra</Row>}
      {params.map((p) => (
        <Row key={p.name} label={p.coderDetail ? p.name : `$var.${p.name}`}>
          <Code>?{urlParamKey(p)}=</Code> {p.default === undefined ? "required" : `optional (default ${p.default})`}
          {p.values && `; one of ${p.values.map((v) => v.value).join(", ")}`}
          {p.pattern !== undefined && `; matching ${p.pattern}`}
        </Row>
      ))}
      <Row label="Always">
        <Code>$session.source</Code> from an optional <Code>?source=</Code>
      </Row>
    </div>
  );
}

function DisplayPreview({ display }: { display: SessionItem["display"] }) {
  const theme = display?.theme ?? "coder";
  return (
    <div>
      <Row label="Theme">
        {theme === "coder" ? "Light, unless the coder switches to dark (coder settings)" : `Always ${theme}`}
      </Row>
      <Row label="Coders can change">
        {["the keys for answers", ...(theme === "coder" ? ["light or dark"] : []), "showing key badges"].join(", ")}
      </Row>
    </div>
  );
}
