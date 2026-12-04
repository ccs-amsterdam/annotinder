import {
  CHOICE_LABELS,
  DETAIL_CHOICES,
  DETAIL_LABELS,
  type CoderDetail,
  type CoderDetailChoices,
} from "../../../admin/coderDetails";

/**
 * Which of the coders' details go into the download, one by one, with no
 * default (docs/coder-identity.md, "Results"): files name coders by id and
 * pseudonym; a name and an email address can be included or left out, a
 * participant id also included as its hash.
 */
export function CoderDetailsChoice({
  details,
  choices,
  onChange,
}: {
  /** The details the study's coders have. */
  details: CoderDetail[];
  choices: CoderDetailChoices;
  onChange: (choices: CoderDetailChoices) => void;
}) {
  if (details.length === 0) return null;
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <legend className="px-1 text-xs font-semibold">Coders&apos; details (personal data)</legend>
      <p className="text-xs text-muted-foreground">
        The files name coders by their id and pseudonym. Choose for each detail whether it goes along: the download
        waits for your choice.
      </p>
      {details.map((detail) => (
        <div key={detail} role="radiogroup" aria-label={DETAIL_LABELS[detail]} className="flex flex-wrap gap-3">
          <span className="w-32 font-medium">{DETAIL_LABELS[detail]}</span>
          {DETAIL_CHOICES[detail].map((choice) => (
            <label key={choice} className="flex items-center gap-1.5">
              <input
                type="radio"
                name={`detail-${detail}`}
                checked={choices[detail] === choice}
                onChange={() => onChange({ ...choices, [detail]: choice })}
              />
              {CHOICE_LABELS[choice]}
            </label>
          ))}
        </div>
      ))}
      {details.includes("participantId") && (
        <p className="text-xs text-muted-foreground">
          The hash is the SHA-256 of the participant id as stored, so you can still match it with the panel (the README
          says how). It is pseudonymised, not anonymous: an id that can be guessed can be found.
        </p>
      )}
    </fieldset>
  );
}
