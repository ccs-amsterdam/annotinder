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
  it("adds them by name as they are, without an address", async () => {
    const sent = notice(["bob", "Smith, J."]);
    expect(screen.queryByText(/These are email addresses/)).toBeNull();
    expect(addButton().textContent).toContain("Add these 2 coders");
    fireEvent.click(addButton());
    await waitFor(() => expect(sent).toEqual([{ coders: [{ name: "bob" }, { name: "Smith, J." }] }]));
  });

  it("email addresses are the addresses, with a shortened name", async () => {
    const sent = notice(["bob@uni.nl"]);
    fireEvent.click(screen.getByText(/These are email addresses/));
    fireEvent.click(addButton());
    await waitFor(() => expect(sent).toEqual([{ coders: [{ name: "b***@uni.nl", email: "bob@uni.nl" }] }]));
  });

  it("an address another coder has says so and adds nothing", () => {
    notice(["ANNA@uni.nl"]);
    fireEvent.click(screen.getByText(/These are email addresses/));
    expect(screen.getByText(/Another coder has this email address/)).toBeTruthy();
    expect(addButton().disabled).toBe(true);
  });
});
