import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { CoderSignup } from "@annotinder/contracts";
import {
  adminHeaders,
  addCoders,
  coder,
  codersInvite,
  codersWithDetails,
  createSet,
  db,
  expert,
  redeploy,
  server,
  signIn,
  studyLink,
} from "./coderHarness.js";

// Expert coders who register themselves (docs/coder-identity.md §5), and
// expert coders named after their login.

async function setSignup(signup: Partial<CoderSignup>): Promise<void> {
  const study = (await (await server.request("/api/study/1", { headers: adminHeaders })).json()) as {
    name: string;
    coderSignup: CoderSignup;
  };
  const res = await server.request("/api/study/1", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ name: study.name, coderSignup: { ...study.coderSignup, ...signup } }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
}

/** A coder who signs in with this address on the study's link. */
async function newcomer(email: string, name?: string) {
  await signIn(email, email);
  if (name) await db.execute(sql`UPDATE users SET name = ${name} WHERE email = ${email}`);
  return coder(email, await studyLink());
}

const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { code?: string }) });

describe("coders who register themselves", () => {
  it("anyone of the domain registers, named after their login, up to the maximum", async () => {
    await setSignup({ open: true, emailDomain: "uni.nl", maxCoders: 1 });
    await redeploy({}, [codersInvite({ mode: "all" })]);

    const kim = await newcomer("kim@dept.uni.nl", "Kim Jansen");
    expect((await kim.call("/session")).status).toBe(200);
    expect((await codersWithDetails()).map((c) => [c.name, c.email])).toEqual([["Kim Jansen", "kim@dept.uni.nl"]]);
    expect(await errorOf(await (await newcomer("x@other.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "email_not_allowed",
    });
    expect(await errorOf(await (await newcomer("sam@uni.nl")).call("/session"))).toMatchObject({
      status: 403,
      code: "study_full",
    });
  });

  it("nobody registers while it is off, nor where each coder has their own set", async () => {
    await redeploy({}, [codersInvite({ mode: "all" })]);
    expect(await errorOf(await (await newcomer("a@example.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "email_not_allowed",
    });
    await addCoders(["anna"]);
    await createSet("anna", ["unit-1"], "coder_set");
    await setSignup({ open: true });
    await redeploy({}, [codersInvite()]);
    expect(await errorOf(await (await newcomer("b@example.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "email_not_allowed",
    });
  });
});

describe("an expert coder's name", () => {
  it("comes from their login when the researchers gave none, and is kept when they did", async () => {
    await addCoders([{ name: "anna", email: "anna@example.org" }]);
    const res = await server.request("/api/study/1/coders", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [{ email: "bob@example.org" }] }),
    });
    expect(res.status).toBe(201);
    await redeploy({}, [codersInvite({ mode: "all" })]);
    await db.execute(sql`UPDATE users SET name = 'Login Name'`);
    await (await expert("anna")).call("/session");
    await (await newcomer("bob@example.org", "Bob Bakker")).call("/session");
    expect((await codersWithDetails()).map((c) => c.name)).toEqual(["anna", "Bob Bakker"]);
  });
});
