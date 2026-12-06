/**
 * The URL of an `::audio` or `::video` value, if a player may load it:
 * `https:`, or a `data:` URL of that kind of media (`data:audio/...`); else
 * null. Media is hosted elsewhere (no uploads); `http:` would be blocked as
 * mixed content, and other schemes (`javascript:`, `blob:`) never come from units.
 */
export function mediaUrl(text: string, kind: "audio" | "video"): string | null {
  const value = text.trim();
  if (!value) return null;
  if (value.slice(0, 5).toLowerCase() === "data:")
    return value.slice(5, 5 + kind.length + 1).toLowerCase() === `${kind}/` ? value : null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}
