// Setting up a study for the benchmark: units, a design in one of the modes
// (names.mjs `MODES`), a deployment, and how its coders come in.
import {
  asList,
  coderStudyId,
  codersColumnBody,
  expertCodersBody,
  designBody,
  expertEmail,
  joinBody,
  distributionBody,
  modeOf,
  paths,
  unitBody,
} from "./names.mjs";

const UPLOAD_PAGE = 200; // the most units per upload

/** Uploads `count` units; their ids in order. */
async function uploadUnits(api, studyId, count) {
  const ids = [];
  for (let start = 0; start < count; start += UPLOAD_PAGE) {
    const page = [];
    for (let n = start; n < Math.min(count, start + UPLOAD_PAGE); n++) page.push(unitBody(n));
    const created = asList(await api("POST", paths.units(studyId), { units: page }));
    ids.push(...created.map((unit) => unit.id));
  }
  return ids;
}

/**
 * Saves the design, how coders join and the distribution, and reads them
 * back: fails if the server kept another mode than asked (e.g. dropped a setting).
 */
async function saveDesign(api, studyId, name, mode) {
  const saved = await api("POST", paths.design(studyId), designBody(mode));
  await api("PUT", paths.study(studyId), joinBody(name, mode));
  await api("PUT", paths.distribution(studyId), distributionBody(mode));
  const stored = await api("GET", paths.study(studyId));
  const resolved = modeOf(stored, await api("GET", paths.distribution(studyId)));
  if (resolved !== mode)
    throw new Error(`Study ${studyId}: asked for mode "${mode}", the stored design is "${resolved}"`);
  return saved.id;
}

/** How each coder comes in: the study's one link, and for experts the address they sign in with. */
async function coderLogins(api, studyId, mode, coders) {
  const [link] = asList(await api("GET", paths.links(studyId)));
  return Array.from({ length: coders }, (_, n) => ({
    secret: link.secret,
    email: mode === "experts" ? expertEmail(n) : null,
  }));
}

/**
 * A deployed study with `units` units for `coders` coders in `mode`:
 * `{ studyId, coderStudyId, mode, units, coders, logins }` (`coderStudyId`: the
 * study's id in the coder API; `logins[n]`: how coder n comes in, `{ secret, email }`).
 */
export async function createStudy(api, { name, mode, units, coders }) {
  const study = await api("POST", paths.studies, { name });
  const unitIds = await uploadUnits(api, study.id, units);
  if (mode === "experts") {
    const created = await api("POST", paths.coders(study.id), expertCodersBody(coders));
    const ids = created.coders.map((c) => c.coder);
    await api("PUT", paths.codersColumn(study.id), codersColumnBody(unitIds, ids));
  }
  const designVersionId = await saveDesign(api, study.id, name, mode);
  await api("PUT", paths.deployment(study.id), { designVersionId });
  const logins = await coderLogins(api, study.id, mode, coders);
  return { studyId: study.id, coderStudyId: coderStudyId(study), mode, units, coders, logins };
}

/**
 * Checks a coder's session against the study's mode, by the number of units
 * the server says they will get: unknown in a shared queue (it depends on
 * the other coders), all units for a crowd without one, their own share for
 * an expert. Throws when the server runs another mode than the one measured.
 */
export function checkSessionMode(study, totalUnits) {
  const share = [Math.floor(study.units / study.coders), Math.ceil(study.units / study.coders)];
  const ok =
    study.mode === "shared"
      ? totalUnits === null
      : study.mode === "all"
        ? totalUnits === study.units
        : share.includes(totalUnits);
  if (!ok) {
    throw new Error(
      `Study ${study.studyId}: mode "${study.mode}" with ${study.units} units and ${study.coders} coders, but a coder gets ${totalUnits} units`,
    );
  }
}
