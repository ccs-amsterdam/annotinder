import { urlParamKey, type SessionItem, type UrlParam } from "@annotinder/contracts";

// A link per value of a URL parameter with listed values (`LinksPerValueDialog`).

/** The URL parameters with listed values: the ones a link per value is made for. */
export const listedParams = (session: SessionItem | null): UrlParam[] =>
  (session?.urlParams ?? []).filter((p) => p.values !== undefined);

/** The link with this parameter's value filled in (its placeholder replaced, or the value added). */
export function withValue(link: string, param: UrlParam, value: string): string {
  const key = urlParamKey(param);
  const placeholder = `${key}=<${param.name}>`;
  const filled = `${key}=${encodeURIComponent(value)}`;
  if (link.includes(placeholder)) return link.replace(placeholder, filled);
  return `${link}${link.includes("?") ? "&" : "?"}${filled}`;
}
