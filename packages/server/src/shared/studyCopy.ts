import { CODER_SET, isSetType, type Recipe, type StudyCopy, type UnitData } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createStudyFromRecipe, type RecipeOptions } from "./recipes.js";
import { listSetGroups } from "./sets.js";
import type { StudyRow } from "./studies.js";
import { designVersionUnits, type DesignVersionRow } from "./designVersions.js";
import { draftUnits, latestDesignVersion, type UnitRow } from "./units.js";

// Copying a study (contracts `StudyCopySchema`): a new study, made as a
// recipe (shared/recipes.ts), with the latest design and/or the draft
// units and their columns with a role. Coders, answers and settings stay
// with the original; so do coder sets, which name its coders.

/** A new study with what `copy` asks of study `studyId`, within the transaction `tx`. */
export async function copyStudy(tx: Db, studyId: number, copy: StudyCopy, options: RecipeOptions): Promise<StudyRow> {
  const latest = await latestDesignVersion(tx, studyId);
  const units = copy.units ? await draftUnits(tx, studyId) : [];
  const recipe: Recipe = {
    name: copy.name,
    kind: copy.kind,
    units: units.map((u) => ({ id: u.externalId, data: u.data as UnitData })),
    coders: [],
    sets: copy.units ? await setsOf(tx, studyId, units) : [],
    design: designOf(latest, copy),
    deploy: false,
  };
  return (await createStudyFromRecipe(tx, recipe, options)).study;
}

/** The design to copy: the latest version (`copy.design`), else none; with the unit fields of the units copied. */
function designOf(latest: DesignVersionRow | undefined, copy: StudyCopy): Recipe["design"] {
  const fields = latest ? designVersionUnits(latest).fields.filter((f) => f.name !== CODER_SET) : [];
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

/** The draft's columns with a role but `coder_set`, naming its units by their ids. */
async function setsOf(db: Db, studyId: number, units: UnitRow[]): Promise<Recipe["sets"]> {
  const ids = new Map(units.map((u) => [u.id, u.externalId]));
  const groups = (await listSetGroups(db, studyId)).filter((g) => g.name !== CODER_SET);
  return groups.map((g) => ({
    column: g.name,
    sets: g.sets.map((s) => ({
      name: s.name,
      units: s.unitIds.flatMap((id) => ids.get(id) ?? []),
      ordered: s.ordered,
    })),
  }));
}
