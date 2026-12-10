import type { UnansweredPlace } from "../../../studyManager/types";
import { placeText } from "./unansweredText";

/** The places the coder left something open, one per line. */
export function UnansweredPlaces({ places }: { places: UnansweredPlace[] }) {
  return (
    <ul className="space-y-0.5 text-sm text-foreground">
      {places.map((place) => (
        <li key={place.phaseIndex}>{placeText(place)}</li>
      ))}
    </ul>
  );
}
