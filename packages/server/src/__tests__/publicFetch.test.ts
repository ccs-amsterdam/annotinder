import { describe, expect, it } from "vitest";
import { fetchPublic, privateAddress } from "../shared/publicFetch.js";

// Fetching client metadata documents from the public internet only
// (shared/publicFetch.ts): no address of a private or special network, also
// not written as IPv6 forms that map or translate to one.

describe("private addresses", () => {
  it("are the special-purpose IPv4 networks", () => {
    for (const address of [
      "0.0.0.0",
      "10.1.2.3",
      "100.64.0.1",
      "100.127.255.254",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.0.0.8",
      "192.168.1.1",
      "198.18.0.1",
      "198.19.255.255",
      "224.0.0.1",
      "240.0.0.1",
      "255.255.255.255",
    ])
      expect(privateAddress(address), address).toBe(true);
  });

  it("are the special-purpose IPv6 networks, and IPv4 ones in IPv6 forms", () => {
    for (const address of [
      "::",
      "::1",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      // IPv4-mapped, also in hex and in capitals
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::FFFF:7F00:1",
      "::ffff:a9fe:a9fe",
      "0:0:0:0:0:ffff:a00:1",
      // IPv4-compatible, NAT64, 6to4, Teredo
      "::7f00:1",
      "64:ff9b::7f00:1",
      "64:ff9b::808:808",
      "2002:7f00:1::",
      "2001:0:4136:e378::1",
    ])
      expect(privateAddress(address), address).toBe(true);
  });

  it("are not public addresses, also mapped ones; what isn't an address is refused", () => {
    for (const address of ["8.8.8.8", "100.128.0.1", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8"])
      expect(privateAddress(address), address).toBe(false);
    expect(privateAddress("example.org")).toBe(true);
  });
});

describe("fetching", () => {
  it("refuses private addresses before connecting, also a host that resolves to one", async () => {
    for (const url of [
      "https://127.0.0.1/client.json",
      "https://[::ffff:7f00:1]/client.json",
      "https://[64:ff9b::a9fe:a9fe]/client.json",
      "https://localhost/client.json",
    ])
      await expect(fetchPublic(url), url).rejects.toThrow(/public internet/);
    await expect(fetchPublic("http://example.org/client.json")).rejects.toThrow("Only https");
  });
});
