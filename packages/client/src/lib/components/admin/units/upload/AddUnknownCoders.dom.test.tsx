// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CodersCreate } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { AddUnknownCoders } from "./AddUnknownCoders";

afterEach(cleanup);

/** The notice for a file whose coder_set names `unknown`; returns what was sent to make coders. */
function notice(unknown: string[], existing = [{ name: "anna", email: "anna@uni.nl" }]) {
  const sent: CodersCreate[] = [];
  const client = {
    studyId: 1,
    createCoders: async (body: CodersCreate) => {
      sent.push(body);
      return { coders: [] };
    },
    listCoders: async () => ({ coders: [] }),
  } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddUnknownCoders client={client} unknown={unknown} existing={existing} />
    </QueryClientProvider>,
  );
  return sent;
}

const addButton = () => screen.getByRole<HTMLButtonElement>("button", { name: /^Add/ });

describe("adding the coders a file names", () => {
  it("adds the addresses as coders, without a name", async () => {
    const sent = notice(["bob@uni.nl", "cleo@uni.nl"]);
    expect(addButton().textContent).toContain("Add these 2 coders");
    fireEvent.click(addButton());
    await waitFor(() => expect(sent).toEqual([{ coders: [{ email: "bob@uni.nl" }, { email: "cleo@uni.nl" }] }]));
  });

  it("a value that isn't an address, or an address another coder has, says so and adds nothing", () => {
    notice(["bob", "ANNA@uni.nl"]);
    expect(screen.getByText(/Not an email address: bob/)).toBeTruthy();
    expect(screen.getByText(/Another coder has this email address/)).toBeTruthy();
    expect(addButton().disabled).toBe(true);
  });
});
