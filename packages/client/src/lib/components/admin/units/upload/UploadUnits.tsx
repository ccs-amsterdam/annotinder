import { useMemo, useState, type ReactNode } from "react";
import { TEST_SET, isMediaKind, type SetGroupResponse, type UnitField } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { useCreateUnitsMutation, usePutSetGroupMutation, useStudyKind, useUnitsQuery } from "../../../../admin/queries";
import { setColumnChoices } from "../../../../admin/setsFromColumn";
import type { CsvUnits } from "../../../../admin/csv";
import { setLikeFields, uploadFailureText, uploadUnits, type JoinMode } from "../../../../admin/uploadUnits";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../../../help/HelpButton";
import { CsvUnitsForm } from "./CsvUnitsForm";
import { JoinSets, ReplaceExisting } from "./UploadChoices";

/**
 * Uploading units from a CSV (docs/client.md §7, "Units"): choose a file,
 * then per column whether and as which field it is uploaded, and its type.
 * Columns named like a field of the study are linked to it (and keep its
 * type); "Use column names" gives every other column its own (valid) name.
 * A column of JSON objects is a set column, not data. Values are checked
 * against the types before anything is uploaded. `onDone` gets the
 * uploaded fields named like a set column, to make sets from.
 */
export function UploadUnits({
  client,
  studyFields,
  groups,
  onDone,
}: {
  client: ResearcherApi;
  studyFields: UnitField[];
  /** The study's set columns. */
  groups: SetGroupResponse[];
  onDone: (setLike: string[]) => void;
}) {
  const createUnits = useCreateUnitsMutation(client);
  const crowd = useStudyKind(client) === "crowd";
  const setColumns = useMemo(() => setColumnChoices(groups, crowd), [groups, crowd]);
  const putGroup = usePutSetGroupMutation(client);
  const existingUnits = useUnitsQuery(client).data ?? [];
  // Per set column: what to do with the new units
  const [addTo, setAddTo] = useState<Record<string, "" | JoinMode>>({});
  const [seed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const [overwriteCoded, setOverwriteCoded] = useState(false);
  const [result, setResult] = useState<CsvUnits | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // Units that already exist (by id), and which of those were coded.
  const byId = new Map(existingUnits.map((u) => [u.externalId, u]));
  const replaced = result ? result.units.filter((u) => byId.has(u.externalId)) : [];
  const coded = replaced.filter((u) => byId.get(u.externalId)!.coded);
  const added = result ? result.units.filter((u) => !byId.has(u.externalId)) : [];
  // Set columns the new units could join (not test_set: test units are chosen; not those the file sets)
  const joinable = groups.filter(
    (g) => g.name !== TEST_SET && g.sets.length > 0 && !result?.setColumns.includes(g.name),
  );

  async function upload() {
    if (!result) return;
    setFailure(null);
    const outcome = await uploadUnits(
      {
        units: result.units,
        fields: result.fields.filter((f) => isMediaKind(f.type)),
        overwrite,
        overwriteCoded,
        join: joinable.flatMap((group) => {
          const mode = addTo[group.name];
          return mode ? [{ group, mode }] : [];
        }),
        addedIds: added.map((u) => u.externalId),
        seed,
      },
      {
        createUnits: (body) => createUnits.mutateAsync(body),
        listUnits: () => client.listUnits(),
        putSetGroup: (group, body) => putGroup.mutateAsync({ group, body }),
      },
      setProgress,
    );
    setProgress(null);
    if (outcome.error === null)
      onDone(
        setLikeFields(
          result.uploaded,
          groups.map((g) => g.name),
        ),
      );
    else setFailure(uploadFailureText(outcome, result.units.length));
  }

  return (
    <Section onCancel={() => onDone([])}>
      <CsvUnitsForm studyFields={studyFields} setColumns={setColumns} onResult={setResult} />
      {result && (
        <ReplaceExisting
          replaced={replaced.length}
          coded={coded.length}
          overwrite={overwrite}
          overwriteCoded={overwriteCoded}
          onOverwrite={setOverwrite}
          onOverwriteCoded={setOverwriteCoded}
        />
      )}
      {result && result.errors.length === 0 && (
        <JoinSets added={added.length} groups={joinable} addTo={addTo} onChange={setAddTo} />
      )}
      {result && (
        <div className="flex items-center gap-3">
          <Button
            onClick={() => void upload()}
            disabled={
              result.errors.length > 0 ||
              progress !== null ||
              (replaced.length > 0 && !overwrite) ||
              (overwrite && coded.length > 0 && !overwriteCoded)
            }
          >
            {progress !== null
              ? `Uploading ${progress} / ${result.units.length}...`
              : `Upload ${result.units.length} units`}
          </Button>
          {failure && <p className="text-sm text-destructive">{failure}</p>}
        </div>
      )}
    </Section>
  );
}

function Section({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          Upload units from CSV <HelpButton topic="uploading-units" label="Help: uploading units" />
        </h3>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {children}
    </section>
  );
}
