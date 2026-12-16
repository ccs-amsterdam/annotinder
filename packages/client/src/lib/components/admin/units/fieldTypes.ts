import type { UnitFieldType } from "@annotinder/contracts";
import { Film, Hash, Image, List, Music, ToggleLeft, Type } from "lucide-react";

/** An icon per field type. */
export const FIELD_TYPE_ICON: Record<UnitFieldType, typeof Type> = {
  text: Type,
  number: Hash,
  boolean: ToggleLeft,
  list: List,
  image: Image,
  audio: Music,
  video: Film,
};

/**
 * A field type as the interface names it: image, audio and video fields
 * hold links (`audio URL`), not files.
 */
export function fieldTypeLabel(type: UnitFieldType): string {
  return type === "image" || type === "audio" || type === "video" ? `${type} URL` : type;
}
