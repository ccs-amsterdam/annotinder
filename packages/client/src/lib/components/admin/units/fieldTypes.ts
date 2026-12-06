import type { UnitFieldType } from "@annotinder/contracts";
import { Film, FlaskConical, Hash, Image, List, Music, Tags, ToggleLeft, Type } from "lucide-react";

/** An icon per field type. */
export const FIELD_TYPE_ICON: Record<UnitFieldType, typeof Type> = {
  text: Type,
  number: Hash,
  boolean: ToggleLeft,
  list: List,
  image: Image,
  audio: Music,
  video: Film,
  set: Tags,
  test_set: FlaskConical,
};

/**
 * A field type as the interface names it: image, audio and video fields
 * hold links (`audio URL`), not files.
 */
export function fieldTypeLabel(type: UnitFieldType): string {
  return type === "image" || type === "audio" || type === "video" ? `${type} URL` : type;
}
