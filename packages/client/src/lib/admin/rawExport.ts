import { strFromU8, unzipSync } from "fflate";
import {
  ResultsExportManifestSchema,
  type AnnotationRow,
  type CoderDeletion,
  type CoderProgress,
  type DeploymentVersion,
  type JoinedBy,
  type DesignVersion,
  type Device,
  type ResultsExportManifest,
  type SetGroupResponse,
  type UnitStop,
  type UnitVersion,
} from "@annotinder/contracts";

// The server's raw results export (docs/api/researcher.md "exportResults"): a zip of
// JSON lines in the researcher API's shapes. The data download builds its
// tables from it (exportData.ts).

/**
 * A coder as the export lists them (the server's `coders.jsonl`): by id,
 * with how they came in, when they were blocked (null:
 * not), their pseudo-ID and their details from the link that aren't
 * personal data; their name, email address (and when it was confirmed),
 * participant id and personal details from the link where the researcher
 * may see them.
 */
export interface ExportedCoder {
  coder: string;
  joinedBy: JoinedBy;
  blockedAt?: string | null;
  pseudoId: string;
  name?: string | null;
  email?: string | null;
  /** When the coder first signed in with that address where the study requires sign-in. */
  emailVerifiedAt?: string | null;
  participantId?: string | null;
  /** Details from the link (the Study entry's URL parameters that are coder details), by name: those not personal data. */
  urlDetails?: Record<string, string>;
  /** Those that are personal data. */
  personalUrlDetails?: Record<string, string>;
  created: string;
}

/** A unit version in an export: without `data` when it was made without the units' data (no `units:read`). */
export type ExportedUnitVersion = Omit<UnitVersion, "data"> & { data?: UnitVersion["data"] };

export interface RawExport {
  manifest: ResultsExportManifest;
  /** Also reset answers (with `retiredAt`). */
  answers: AnnotationRow[];
  units: ExportedUnitVersion[];
  /** The coder sessions, with their progress. */
  sessions: CoderProgress[];
  /** The study's coders, also ones without a session. */
  coders: ExportedCoder[];
  /** Every design version, with its number as researchers see it. */
  designVersions: (DesignVersion & { number: number })[];
  deployments: DeploymentVersion[];
  sets: SetGroupResponse[];
  devices: Device[];
  /** The deletion log, without its entries' own ids. */
  deletions: Omit<CoderDeletion, "id">[];
  /** The units a “Stop this unit” item holds for, with its reason. */
  stops: UnitStop[];
  /** The coded units (by session) the coder wouldn't get now, the way the study gives out units. */
  unassigned: { sessionId: number; unitId: number }[];
}

/** Reads an export; refuses one that is incomplete (rows that don't match the manifest's counts). */
export function readRawExport(bytes: Uint8Array): RawExport {
  const files = unzipSync(bytes);
  if (!files["manifest.json"]) throw new Error("The export is incomplete (no manifest): download it again");
  const manifest = ResultsExportManifestSchema.parse(JSON.parse(strFromU8(files["manifest.json"])));
  const lines = <T>(name: string): T[] => {
    const rows = files[name]
      ? strFromU8(files[name])
          .split("\n")
          .filter((line) => line.length > 0)
          .map((line) => JSON.parse(line) as T)
      : [];
    if (rows.length !== (manifest.counts[name] ?? 0))
      throw new Error(`The export is incomplete (${name}): download it again`);
    return rows;
  };
  return {
    manifest,
    answers: lines("answers.jsonl"),
    units: lines("units.jsonl"),
    sessions: lines("sessions.jsonl"),
    coders: lines("coders.jsonl"),
    designVersions: lines("design_versions.jsonl"),
    deployments: lines("deployments.jsonl"),
    sets: lines("sets.jsonl"),
    devices: lines("devices.jsonl"),
    deletions: lines("deletions.jsonl"),
    stops: lines("stops.jsonl"),
    unassigned: lines("unassigned.jsonl"),
  };
}
