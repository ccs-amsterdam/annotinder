// This browser's localStorage, which can be unavailable (private windows,
// blocked site data) or full: reading then finds nothing, and writing keeps
// nothing.

/** The value kept under a key; null when there is none, or storage is unavailable. */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The JSON value kept under a key; undefined when there is none, it isn't JSON, or storage is unavailable. */
export function readStoredJson(key: string): unknown {
  const raw = readStored(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** Keeps a value under a key (null removes it); false when storage is unavailable or full. */
export function writeStored(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
