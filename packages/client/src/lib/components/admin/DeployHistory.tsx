import type { ReactNode } from "react";
import type { DeploymentVersion } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { useDeploymentVersionsQuery, useDesignVersionsQuery } from "../../admin/queries";
import { describeVersions } from "../../design/versions";
import { deployedBy, formatWhen } from "../../admin/format";
import { describeUnitChanges } from "../../admin/unitChanges";

/**
 * The deploys, newest first (docs/architecture.md §8.4), as a table: the
 * deploy's number (#3; the questions have their own versions, v2), when,
 * what it changed (the questions' version, the units, the Coders
 * setup; the first deploy: "First deploy", everything), the questions'
 * version note, and who deployed it, on which release.
 */
export function DeployHistory({ client }: { client: ResearcherApi }) {
  const deploys = useDeploymentVersionsQuery(client).data ?? [];
  const designVersions = useDesignVersionsQuery(client).data ?? [];
  const versions = describeVersions(designVersions, deploys[0]?.designVersionId ?? null);
  if (deploys.length === 0) return <p className="text-sm text-muted-foreground">Nothing deployed yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Deploys">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-2 py-1.5 font-medium">Deploy</th>
            <th className="px-2 py-1.5 font-medium">When</th>
            <th className="px-2 py-1.5 font-medium">What changed</th>
            <th className="px-2 py-1.5 font-medium">Note</th>
            <th className="px-2 py-1.5 font-medium">By</th>
          </tr>
        </thead>
        <tbody>
          {deploys.map((v, i) => {
            const number = versions.numberOf(v.designVersionId);
            const note = v.changes.design ? designVersions.find((d) => d.id === v.designVersionId)?.note : null;
            return (
              // The current deploy: a faint leaf tint
              <tr key={v.version} className={`border-b border-border/60 align-top ${i === 0 ? "bg-leaf/10" : ""}`}>
                <td className="px-2 py-1.5 font-mono text-xs whitespace-nowrap text-muted-foreground">#{v.version}</td>
                <td className="px-2 py-1.5 text-xs whitespace-nowrap text-muted-foreground">{formatWhen(v.created)}</td>
                <td className="px-2 py-1.5">
                  <Changes deploy={v} questions={number} />
                </td>
                <td className="px-2 py-1.5 text-xs text-muted-foreground">{note}</td>
                <td className="px-2 py-1.5 text-xs text-muted-foreground">
                  {deployedBy(v) || "–"}
                  {v.client && (
                    <span className="block" title={`AnnoTinder ${v.client.release}, commit ${v.client.commit}`}>
                      on {v.client.release}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What a deploy changed, a tag per part; the first deploy: everything. */
function Changes({ deploy, questions }: { deploy: DeploymentVersion; questions: number | null }) {
  if (deploy.version === 1) return <Tag kind="first">First deploy</Tag>;
  const { design, units, distribution } = deploy.changes;
  const tags = [
    design && (
      <Tag key="questions" kind="questions">
        Questions v{questions ?? "?"}
      </Tag>
    ),
    units && (
      <Tag key="units" kind="units">
        Units: {describeUnitChanges(units)}
      </Tag>
    ),
    distribution && (
      <Tag key="coders" kind="coders">
        Coders setup
      </Tag>
    ),
  ].filter(Boolean);
  if (tags.length === 0) return <span className="text-xs text-muted-foreground">No changes</span>;
  return <span className="flex flex-wrap gap-1">{tags}</span>;
}

const TAG_CLASS = {
  first: "bg-leaf/20 text-foreground",
  questions: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
  units: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  coders: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
} as const;

function Tag({ kind, children }: { kind: keyof typeof TAG_CLASS; children: ReactNode }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TAG_CLASS[kind]}`}>
      {children}
    </span>
  );
}
