import { type Distribution, type Divide, type ParticipantParam, type SelfSignUp } from "@annotinder/contracts";
import { WAY_LABELS } from "../../../admin/studyKind";

// The Coders page's setup in words (`CodersSetup`): a line per choice.

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Divided units' numbers: "2 to 3 coders per unit, at most 20 units per coder, batches of 50". */
export function divideText(divide: Divide): string {
  const { min = 1, max } = divide.codersPerUnit ?? {};
  const coders =
    max !== undefined && max > min ? `${min} to ${max} coders per unit` : `${plural(min, "coder")} per unit`;
  const units = divide.unitsPerCoder;
  const perCoder =
    units?.min !== undefined && units.max !== undefined
      ? `${units.min} to ${units.max} units per coder`
      : units?.max !== undefined
        ? `at most ${plural(units.max, "unit")} per coder`
        : units?.min !== undefined
          ? `at least ${plural(units.min, "unit")} per coder`
          : null;
  const batch = divide.batchSize !== undefined ? `batches of ${divide.batchSize}` : null;
  return [coders, perCoder, batch].filter(Boolean).join(", ");
}

/** How units are given out: "I assign them", "Automatically divide units: 1 coder per unit". */
export function wayText(distribution: Distribution, grouped: boolean): string {
  switch (distribution.mode) {
    case "own":
      return `${WAY_LABELS.team.own}`;
    case "all":
      return `${WAY_LABELS.crowd.all}${grouped ? " in their group" : ""}`;
    case "divided":
      return `${WAY_LABELS.crowd.divided}${grouped ? " within their group" : ""}: ${divideText(distribution.divide)}`;
  }
}

/** How a crowd's coders take part. */
export const takePartText = (param: ParticipantParam | null): string =>
  param ? `individual links, with the participant id in ?${param.param}=` : "a single link";

/** The most coders in words. */
export const maxCodersText = (maxCoders: number | null) => (maxCoders === null ? "no limit" : String(maxCoders));

/** A team's way of joining in words. */
export const joinText = (signUp: SelfSignUp | null) =>
  !signUp
    ? "the coders you add"
    : signUp.emailDomain
      ? `anyone with the link and an address at ${signUp.emailDomain}`
      : "anyone with the link";
