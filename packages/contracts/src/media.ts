/**
 * Media by URL: images, audio and video that units link to (AnnoTinder
 * stores no files). A unit field of type `image`, `audio` or `video` holds
 * such links, checked at upload (unitFields.ts); a layout shows them with
 * `::image`, `::audio` and `::video` (references.ts).
 */
export const MEDIA_KINDS = ["image", "audio", "video"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const isMediaKind = (value: string): value is MediaKind => (MEDIA_KINDS as readonly string[]).includes(value);

/** An https link: a host, then a path, query or fragment, without spaces (no `URL` here: contracts run anywhere). */
const HTTPS = /^https:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/i;

/**
 * A link to a file of a kind of media, if it may be loaded: `https:`, or a
 * `data:` URL of that kind (`data:audio/...`); else null. `http:` would be
 * blocked as mixed content; other schemes (`javascript:`, `blob:`) are never
 * a unit's.
 */
export function mediaUrl(text: string, kind: MediaKind): string | null {
  const value = text.trim();
  if (!value) return null;
  if (value.slice(0, 5).toLowerCase() === "data:")
    return value.slice(5, 5 + kind.length + 1).toLowerCase() === `${kind}/` ? value : null;
  return HTTPS.test(value) ? value : null;
}

/** File extensions of each kind (lower case), for guessing a column's kind from its links. */
const EXTENSIONS: Record<MediaKind, readonly string[]> = {
  image: ["jpg", "jpeg", "png", "gif", "webp", "avif", "svg"],
  audio: ["mp3", "m4a", "aac", "oga", "ogg", "opus", "wav", "flac"],
  video: ["mp4", "m4v", "webm", "ogv", "mov"],
};

/**
 * The kind of media a link is a file of, by its extension (or a `data:`
 * URL's type): `image`, `audio` or `video`; null if it isn't a loadable
 * link (`mediaUrl`) or the kind can't be told.
 */
export function mediaKindOfUrl(text: string): MediaKind | null {
  const value = text.trim();
  if (value.slice(0, 5).toLowerCase() === "data:") {
    const kind = /^data:([a-z]+)\//i.exec(value)?.[1].toLowerCase() ?? "";
    return isMediaKind(kind) ? kind : null;
  }
  if (!HTTPS.test(value)) return null;
  // The path: after the host, before a query or fragment
  // (string search, not a regex: a regex here can be slow on links full of `#` or `.`)
  const rest = value.slice("https://".length);
  const end = rest.search(/[?#]/);
  const path = end < 0 ? rest : rest.slice(0, end);
  if (!path.includes("/")) return null;
  const dot = path.lastIndexOf(".");
  const extension = dot < 0 ? "" : path.slice(dot + 1).toLowerCase();
  if (!/^[a-z0-9]+$/.test(extension)) return null;
  return MEDIA_KINDS.find((kind) => EXTENSIONS[kind].includes(extension)) ?? null;
}
