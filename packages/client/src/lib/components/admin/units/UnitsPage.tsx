import { useCallback, useMemo, useState } from "react";
import { CODER_SET, PART_SET, TEST_SET, type RoleColumn } from "@annotinder/contracts";
import { Upload } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useCoderNames,
  useSetGroupsQuery,
  useUnitFieldsQuery,
  useUnitPageQuery,
  useStudyKind,
  useUnitsQuery,
} from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { FieldsPanel } from "./FieldsPanel";
import { UploadUnits } from "./upload/UploadUnits";
import { SplitIntoSets, type SplitColumn } from "./SplitIntoSets";
import { SetsFromColumn } from "./SetsFromColumn";
import { SetColumnsOffer } from "./SetColumnsOffer";
import { TestSetDialog } from "./TestSetDialog";
import { CodersSummary } from "./CodersSummary";
import { UnassignedNotice } from "../coders/UnassignedNotice";
import { HelpButton } from "../../../help/HelpButton";
import { clampOffset, roleCells } from "../../../admin/unitsTable";
import { Pager } from "../Pager";
import { SetsBar, type ShownSet } from "./SetsBar";
import { UnitsList } from "./UnitsList";

const PAGE_SIZE = 50;

/**
 * Units and their sets in one place (docs/client.md §7, docs/architecture.md
 * §6): a table of units with a column per field and per set column (coder
 * set, part set, test set, a crowd's group sets). Pick a set to see its
 * units in its order; select units to put them in a set (UnitsList), or
 * create a set column ("Create special set": the coder set dialog, a split
 * into a part set, a test set, or sets from a column of the units). The
 * coders themselves are on the Coders page (`onOpenCoders`): here a line
 * about them, and the units without a coder.
 */
export function UnitsPage({ client, onOpenCoders }: { client: ResearcherApi; onOpenCoders: () => void }) {
  const fieldsQuery = useUnitFieldsQuery(client);
  const groupsQuery = useSetGroupsQuery(client);
  const unitsQuery = useUnitsQuery(client);
  const [shownSet, setShownSet] = useState<ShownSet | null>(null);
  const [offset, setOffset] = useState(0);
  const [panel, setPanel] = useState<"upload" | "fromColumn" | RoleColumn | null>(null);
  // The column "Make sets from a column" starts with; after an upload, its columns named like sets
  const [fromField, setFromField] = useState<string | undefined>(undefined);
  const [offered, setOffered] = useState<string[]>([]);
  const crowd = useStudyKind(client) === "crowd";

  const pageQuery = useUnitPageQuery(client, { offset, limit: PAGE_SIZE, column: shownSet?.group, set: shownSet?.set });
  const fields = fieldsQuery.data ?? [];
  const groups = useMemo(() => groupsQuery.data ?? [], [groupsQuery.data]);
  const currentSet = shownSet
    ? (groups.find((g) => g.name === shownSet.group)?.sets.find((s) => s.name === shownSet.set) ?? null)
    : null;
  const total = pageQuery.data?.total ?? 0;
  // The last page's units were deleted: show the page that is the last one now
  if (pageQuery.data && !pageQuery.isPlaceholderData && offset !== clampOffset(offset, total, PAGE_SIZE))
    setOffset(clampOffset(offset, total, PAGE_SIZE));
  // A coder set names coders by id: shown by name (or pseudo-ID)
  const names = useCoderNames(client);
  const setLabel = useCallback((group: string, set: string) => (group === CODER_SET ? names.label(set) : set), [names]);
  const cells = useMemo(() => roleCells(groups, setLabel), [groups, setLabel]);

  function makeSetsFrom(field?: string) {
    setFromField(field);
    setPanel("fromColumn");
  }

  function selectSet(next: ShownSet | null) {
    setShownSet(next);
    setOffset(0);
    setPanel(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-lg font-medium">
            Units <HelpButton topic="uploading-units" label="Help: units" />
          </h2>
          <div className="mt-1">
            {fields.length === 0 && (unitsQuery.data?.length ?? 0) === 0 ? (
              <p className="text-xs text-muted-foreground">
                No units yet: upload a CSV to start. Its columns become the units&apos; fields.
              </p>
            ) : (
              <FieldsPanel client={client} fields={fields} />
            )}
          </div>
          <CodersSummary client={client} onOpenCoders={onOpenCoders} />
        </div>
        <Button
          data-guide="upload-units"
          onClick={() => setPanel(panel === "upload" ? null : "upload")}
          className="gap-1.5"
        >
          <Upload className="h-4 w-4" />
          Upload CSV
        </Button>
      </header>

      {panel === "upload" && (
        <UploadUnits
          client={client}
          studyFields={fields}
          groups={groups}
          onDone={(setLike) => {
            setPanel(null);
            setOffered(setLike);
          }}
        />
      )}
      <SetColumnsOffer
        fields={offered}
        onMake={(field) => {
          setOffered(offered.filter((f) => f !== field));
          makeSetsFrom(field);
        }}
        onDismiss={() => setOffered([])}
      />

      <UnassignedNotice client={client}>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onOpenCoders}>
          Open Coders
        </Button>
      </UnassignedNotice>

      <SetsBar
        client={client}
        groups={groups}
        allCount={unitsQuery.data?.length ?? 0}
        current={shownSet}
        setLabel={setLabel}
        onSelect={selectSet}
        // The coder set is made on the Coders page
        onCreate={(column) => (column === CODER_SET ? onOpenCoders() : setPanel(column))}
        onFromColumn={() => makeSetsFrom()}
        onOpenCoders={onOpenCoders}
      />

      {panel === PART_SET && (
        <SplitIntoSets
          key={panel}
          client={client}
          source={shownSet ? `${setLabel(shownSet.group, shownSet.set)} (${shownSet.group})` : null}
          unitIds={currentSet ? currentSet.unitIds : (unitsQuery.data ?? []).map((u) => u.id)}
          groups={groups}
          column={panel satisfies SplitColumn}
          onDone={() => setPanel(null)}
        />
      )}
      {panel === TEST_SET && <TestSetDialog client={client} groups={groups} onDone={() => setPanel(null)} />}
      {panel === "fromColumn" && (
        <SetsFromColumn
          key={fromField}
          client={client}
          fields={fields}
          groups={groups}
          crowd={crowd}
          field={fromField}
          onDone={() => setPanel(null)}
        />
      )}

      <UnitsList
        client={client}
        units={pageQuery.data?.units ?? []}
        allUnits={unitsQuery.data ?? []}
        fields={fields}
        groups={groups}
        cells={cells}
        current={shownSet}
        loading={pageQuery.isLoading}
      />

      <Pager offset={offset} total={total} pageSize={PAGE_SIZE} onOffsetChange={setOffset} />
    </div>
  );
}
