// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Unanswered } from "../../../studyManager/types";
import { UnansweredMenu } from "./UnansweredMenu";
import { UnansweredScreen } from "./UnansweredScreen";

afterEach(cleanup);

const unanswered: Unanswered = {
  count: 3,
  places: [
    { phaseIndex: 0, label: "Your age", kind: "question", count: 1 },
    { phaseIndex: 2, label: "Headlines", kind: "units", count: 2 },
  ],
};

describe("unanswered questions and units", () => {
  it("the menu shows how many and where, and starts showing them", () => {
    const onShow = vi.fn();
    render(<UnansweredMenu unanswered={unanswered} showing={false} onShow={onShow} onStop={() => {}} />);
    fireEvent.click(screen.getByLabelText("3 unanswered"));
    expect(screen.getByText("Your age: not answered")).toBeTruthy();
    expect(screen.getByText("Headlines: 2 units to code")).toBeTruthy();
    fireEvent.click(screen.getByText("Show unanswered"));
    expect(onShow).toHaveBeenCalledOnce();
  });

  it("is lit while showing them, and can stop", () => {
    const onStop = vi.fn();
    render(<UnansweredMenu unanswered={unanswered} showing onShow={() => {}} onStop={onStop} />);
    const icon = screen.getByLabelText("3 unanswered");
    expect(icon.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(icon);
    fireEvent.click(screen.getByText("Stop showing unanswered"));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("isn't there with nothing unanswered", () => {
    const { container } = render(
      <UnansweredMenu unanswered={{ count: 0, places: [] }} showing={false} onShow={() => {}} onStop={() => {}} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("at the end: show them, or finish anyway", () => {
    const onFinish = vi.fn();
    render(<UnansweredScreen unanswered={unanswered} onShow={() => {}} onFinish={onFinish} onBack={() => {}} />);
    expect(screen.getByText("Headlines: 2 units to code")).toBeTruthy();
    fireEvent.click(screen.getByText("Finish anyway"));
    expect(onFinish).toHaveBeenCalledOnce();
  });
});
