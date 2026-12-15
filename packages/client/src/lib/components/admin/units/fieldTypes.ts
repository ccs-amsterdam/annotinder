import type { UnitFieldType } from "@annotinder/contracts";
import { Film, FlaskConical, Hash, Image, List, Music, Shapes, Tags, ToggleLeft, Type } from "lucide-react";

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
  group: Shapes,
};

/**
 * A field type as the interface names it: image, audio and video fields
 * hold links (`audio URL`), not files; a group set's type is `group set`.
 */
export function fieldTypeLabel(type: UnitFieldType): string {
  if (type === "group") return "group set";
  return type === "image" || type === "audio" || type === "video" ? `${type} URL` : type;
}
