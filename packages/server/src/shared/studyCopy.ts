import {
  CODER_SET,
  isRoleColumn,
  isSetType,
  type Recipe,
  type StudyCopy,
  type StudyKind,
  type UnitData,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createStudyFromRecipe, type RecipeOptions } from "./recipes.js";
import { listSetGroups } from "./sets.js";
import type { StudyRow } from "./studies.js";
import { designVersionUnits, type DesignVersionRow } from "./designVersions.js";
import { draftUnits, latestDesignVersion, type UnitRow } from "./units.js";

// Copying a study (contracts `StudyCopySchema`): a new study, made as a
// recipe (shared/recipes.ts), with the latest design and/or the draft
// units and their columns with a role. Coders, answers and settings stay
// with the original; so do coder sets, which name its coders, and, in a
// team's copy, group sets (only a crowd has them).

/** Whether a copy as `kind` takes the column of this name: not `coder_set`, and group sets only into a crowd. */
const copiesColumn = (kind: StudyKind, name: string) => name !== CODER_SET && (kind === "crowd" || isRoleColumn(name));

/** A new study with what `copy` asks of study `studyId`, within the transaction `tx`. */
export async function copyStudy(tx: Db, studyId: number, copy: StudyCopy, options: RecipeOptions): Promise<StudyRow> {
  const latest = await latestDesignVersion(tx, studyId);
  const units = copy.units ? await draftUnits(tx, studyId) : [];
  const recipe: Recipe = {
    name: copy.name,
    kind: copy.kind,
    units: units.map((u) => ({ id: u.externalId, data: u.data as UnitData })),
    coders: [],
    sets: copy.units ? await setsOf(tx, studyId, units, copy.kind) : [],
    design: designOf(latest, copy),
    deploy: false,
  };
  return (await createStudyFromRecipe(tx, recipe, options)).study;
}

/** The design to copy: the latest version (`copy.design`), else none; with the unit fields of the units copied. */
function designOf(latest: DesignVersionRow | undefined, copy: StudyCopy): Recipe["design"] {
  const fields = latest
    ? designVersionUnits(latest).fields.filter((f) => !isSetType(f.type) || copiesColumn(copy.kind, f.name))
    : [];
  const units = { fields: copy.units ? fields : fields.filter((f) => !isSetType(f.type)) };
  if (!copy.design || !latest) return { items: [], units };
  return {
    formatVersion: latest.formatVersion,
    ...(latest.note ? { note: latest.note } : {}),
    ...(latest.public ? { public: latest.public as Recipe["design"]["public"] } : {}),
    session: latest.session as Recipe["design"]["session"],
    units,
    items: latest.items as Recipe["design"]["items"],
  };
}

/** The draft's columns stored as sets that a copy as `kind` takes (`copiesColumn`), naming its units by their ids. */
async function setsOf(db: Db, studyId: number, units: UnitRow[], kind: StudyKind): Promise<Recipe["sets"]> {
  const ids = new Map(units.map((u) => [u.id, u.externalId]));
  const groups = (await listSetGroups(db, studyId)).filter((g) => copiesColumn(kind, g.name));
  return groups.map((g) => ({
    column: g.name,
    sets: g.sets.map((s) => ({
      name: s.name,
      units: s.unitIds.flatMap((id) => ids.get(id) ?? []),
      ordered: s.ordered,
    })),
  }));
}
