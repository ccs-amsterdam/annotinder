import { describe, expect, it } from "vitest";
import { oauthDefaultScopes, oauthScopesFor, oauthScopesProblem } from "./oauth.js";

describe("OAuth scopes by audience", () => {
  it("gives coders' personal data to API keys only, and never by default", () => {
    expect(oauthScopesFor("api")).toContain("coders:details");
    expect(oauthScopesFor("mcp")).not.toContain("coders:details");
    expect(oauthDefaultScopes("api")).toEqual(oauthScopesFor("mcp"));
    expect(oauthDefaultScopes("mcp")).toEqual(oauthScopesFor("mcp"));
  });

  it("says why scopes can't be given", () => {
    expect(oauthScopesProblem("api", ["results:read", "coders:details"])).toBeNull();
    expect(oauthScopesProblem("api", ["coders:details"])).toMatch(/needs results:read/);
    expect(oauthScopesProblem("mcp", ["results:read", "coders:details"])).toMatch(/never/);
    expect(oauthScopesProblem("mcp", ["studies:read", "nonsense"])).toMatch(/^Scopes:/);
    expect(oauthScopesProblem("api", [])).toMatch(/^Scopes:/);
  });
});
