/** Whether a URL is on this machine (`localhost`, `127.0.0.1` or `[::1]`). */
export const isLoopbackUrl = (url: URL): boolean => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
