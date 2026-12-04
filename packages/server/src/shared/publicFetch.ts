import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

// Fetching from addresses on the public internet only: an AI assistant's
// client metadata document (oauth.ts) is at a URL anyone can name, and the
// server must not be a way into the networks it can reach (SSRF).

/** Networks that aren't the public internet (IANA special-purpose registries). */
const NOT_PUBLIC = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata services
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24], // documentation
  ["192.168.0.0", 16],
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
] as const)
  NOT_PUBLIC.addSubnet(network, prefix, "ipv4");
// IPv4-mapped addresses (::ffff:0:0/96, also in hex: ::ffff:7f00:1) are checked as the IPv4 address they map
for (const [network, prefix] of [
  ["::", 96], // unspecified, loopback, IPv4-compatible
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48],
  ["100::", 64], // discard
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local
  ["ff00::", 8], // multicast
] as const)
  NOT_PUBLIC.addSubnet(network, prefix, "ipv6");

/** Whether an IP address is private, loopback or otherwise not on the public internet (not an address: true). */
export function privateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  return NOT_PUBLIC.check(address, family === 4 ? "ipv4" : "ipv6");
}

/**
 * Resolves a host for the connection itself, refusing it unless every
 * address it has is public: the address checked is the one connected to,
 * so a host that changes its address in between (DNS rebinding) can't
 * slip through.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (addresses.length === 0 || addresses.some((a) => privateAddress(a.address)))
      return callback(Object.assign(new Error(`${hostname} is not on the public internet`), { code: "EACCES" }), "");
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

/** Statuses whose response has no body. */
const NO_BODY = new Set([204, 205, 304]);

/**
 * GETs an https URL on the public internet (`publicLookup`), without
 * following redirects, within `timeoutMs`, and refusing a body over
 * `maxBytes`. Throws for a private address, a timeout or a body too large.
 */
export async function fetchPublic(
  url: string,
  { maxBytes = 64 * 1024, timeoutMs = 5000 }: { maxBytes?: number; timeoutMs?: number } = {},
): Promise<Response> {
  const target = new URL(url);
  if (target.protocol !== "https:") throw new Error("Only https");
  const host = target.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && privateAddress(host)) throw new Error(`${host} is not on the public internet`);
  return new Promise((resolve, reject) => {
    const req = request(
      target,
      { lookup: publicLookup, signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) req.destroy(new Error("The response is too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => {
          const status = res.statusCode && res.statusCode >= 200 && res.statusCode <= 599 ? res.statusCode : 502;
          resolve(new Response(NO_BODY.has(status) ? null : Buffer.concat(chunks), { status }));
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}
