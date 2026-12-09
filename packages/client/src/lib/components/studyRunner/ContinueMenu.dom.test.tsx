// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SessionDevice } from "@annotinder/contracts";
import type { CoderApi, ContinueApi } from "../../api/httpCoderApi";
import { ContinueMenu } from "./ContinueMenu";
import { deviceName, emailLink } from "./continueMenuText";

afterEach(cleanup);

const device = (id: number, current: boolean, browser: string, os: string): SessionDevice => ({
  id,
  deviceType: "phone",
  browser,
  os,
  created: new Date("2026-12-01T10:00:00Z"),
  current,
});

/** An API with a continue link and these devices; what was asked of it. */
function fakeApi(devices: SessionDevice[]) {
  let token = "first-token";
  const api = {
    getContinueLink: vi.fn(async () => ({ token })),
    newContinueLink: vi.fn(async () => ({ token: (token = "second-token") })),
    listDevices: vi.fn(async () => devices),
    removeDevice: vi.fn(async () => {}),
  };
  return api as typeof api & CoderApi & ContinueApi;
}

async function opened(devices: SessionDevice[]) {
  const api = fakeApi(devices);
  render(<ContinueMenu coderApi={api} />);
  fireEvent.click(screen.getByLabelText("Continue on another device"));
  await screen.findByLabelText("Continue link");
  return api;
}

const shownLink = () => (screen.getByLabelText("Continue link") as HTMLInputElement).value;

describe("the continue menu", () => {
  it("shows the session's continue link, to copy or email, and warns not to share it", async () => {
    await opened([device(1, true, "Safari", "iOS")]);
    expect(new URL(shownLink()).searchParams.get("continue")).toBe("first-token");
    expect(screen.getByText("Email it to yourself").closest("a")!.getAttribute("href")).toBe(emailLink(shownLink()));
    expect(screen.getByText(/Anyone with this link can continue your work, so don.t share it/)).toBeTruthy();
    // One device: no list
    expect(screen.queryByText(/This study is open on/)).toBeNull();
  });

  it("makes a new link after confirming that the old one stops working", async () => {
    const api = await opened([]);
    fireEvent.click(screen.getByText("New continue link"));
    expect(screen.getByText("The old link stops working.")).toBeTruthy();
    fireEvent.click(screen.getByText("Make a new link"));
    await vi.waitFor(() => expect(new URL(shownLink()).searchParams.get("continue")).toBe("second-token"));
    expect(api.newContinueLink).toHaveBeenCalledTimes(1);
  });

  it("lists the devices, this one without Remove, and removes another", async () => {
    const api = await opened([device(1, true, "Safari", "iOS"), device(2, false, "Firefox", "Linux")]);
    expect(screen.getByText("This study is open on 2 devices")).toBeTruthy();
    expect(screen.getByText("this device")).toBeTruthy();
    expect(screen.getAllByText("Remove")).toHaveLength(1);
    fireEvent.click(screen.getByText("Remove"));
    await vi.waitFor(() => expect(screen.queryByText("This study is open on 2 devices")).toBeNull());
    expect(api.removeDevice).toHaveBeenCalledWith(2);
  });
});

describe("a device's name", () => {
  it("is its browser on its system, with what is known", () => {
    expect(deviceName({ browser: "Safari", os: "iOS" })).toBe("Safari on iOS");
    expect(deviceName({ browser: null, os: "Android" })).toBe("Android");
    expect(deviceName({ browser: null, os: null })).toBe("Unknown device");
  });
});
