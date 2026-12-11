import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  adminHeaders,
  addCoders,
  coder,
  joinSignedIn,
  codersWithDetails,
  createSet,
  db,
  signedInCoder,
  redeploy,
  server,
  setJoin,
  signIn,
  studyLink,
} from "./coderHarness.js";

// Coders who register themselves where coders sign in (the join setting's
// `signup`, docs/coder-identity.md §5), and coders named after their login.

/** Sign-up: open to these addresses, up to this many coders who sign in. */
const signup = (emailDomain: string | null = null, maxCoders: number | null = null) => ({
  open: true,
  emailDomain,
  maxCoders,
});

/** A coder who signs in with this address on the study's link. */
async function newcomer(email: string, name?: string) {
  await signIn(email, email);
  if (name) await db.execute(sql`UPDATE users SET name = ${name} WHERE email = ${email}`);
  return coder(email, await studyLink());
}

const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { code?: string }) });

describe("coders who register themselves", () => {
  it("anyone of the domain registers, named after their login, up to the maximum", async () => {
    await redeploy({}, [joinSignedIn({ mode: "all" }, signup("uni.nl", 1))]);

    const kim = await newcomer("kim@dept.uni.nl", "Kim Jansen");
    expect((await kim.call("/session")).status).toBe(200);
    expect((await codersWithDetails()).map((c) => [c.name, c.email, c.joinedBy, c.distribution])).toEqual([
      ["Kim Jansen", "kim@dept.uni.nl", "signup", "all"],
    ]);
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
    await redeploy({}, [joinSignedIn({ mode: "all" })]);
    expect(await errorOf(await (await newcomer("a@example.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "email_not_allowed",
    });
    // A set per coder can't go with signing up: the distribution is refused while sign-up is open
    await addCoders(["anna"]);
    await createSet("anna", ["unit-1"], "coder_set");
    await setJoin({ signIn: true, signup: signup() });
    const own = await server.request("/api/study/1/distribution", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ distribution: { mode: "own" } }),
    });
    expect(own.status).toBe(400);
    expect(((await own.json()) as { error: string }).error).toContain("signing up");
  });

  it("applies with the deploy: a draft that opens sign-up lets nobody in yet", async () => {
    await redeploy({}, [joinSignedIn({ mode: "all" })]);
    const study = (await (await server.request("/api/study/1", { headers: adminHeaders })).json()) as { name: string };
    const saved = await server.request("/api/study/1", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ name: study.name, join: { signIn: true, signup: signup() } }),
    });
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect(await errorOf(await (await newcomer("early@example.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "email_not_allowed",
    });
    await redeploy({}, [joinSignedIn({ mode: "all" }, signup())]);
    expect((await (await newcomer("early@example.org")).call("/session")).status).toBe(200);
  });
});

describe("the name of a coder who signs in", () => {
  it("comes from their login when the researchers gave none, and is kept when they did", async () => {
    await addCoders([{ name: "anna", email: "anna@example.org" }]);
    const res = await server.request("/api/study/1/coders", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [{ email: "bob@example.org" }] }),
    });
    expect(res.status).toBe(201);
    await redeploy({}, [joinSignedIn({ mode: "all" })]);
    await db.execute(sql`UPDATE users SET name = 'Login Name'`);
    await (await signedInCoder("anna")).call("/session");
    await (await newcomer("bob@example.org", "Bob Bakker")).call("/session");
    expect((await codersWithDetails()).map((c) => c.name)).toEqual(["anna", "Bob Bakker"]);
  });
});
