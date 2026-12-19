import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CollectionStub } from "./api";
import { RunnerHeading } from "./runner-heading";
import { SCROLL_ARM_MS } from "../lib/use-dismiss-on-activity";

/** A stub with only the fields the heading reads. */
function stub(fields: Partial<CollectionStub> & Pick<CollectionStub, "appsheet_key" | "kind">): CollectionStub {
  return { title: null, instruction: null, passage_title: null, passage: null, info: null, parent: null, ...fields };
}

// Shaped like Leap test 1b3a27a7: Part 3 holds two sections, Part 2 has none.
const part3 = stub({
  appsheet_key: "p3",
  kind: "part",
  title: "Part 3.",
  instruction: "You are going to read an extract from an article about grime. For questions 61–70, complete the tasks that follow.",
});
const taskOne = stub({
  appsheet_key: "s1",
  kind: "section",
  title: "TASK ONE",
  instruction: "For questions 61–67, choose the correct heading i–xv for paragraphs A–G.",
  parent: part3,
});
const taskTwo = stub({
  appsheet_key: "s2",
  kind: "section",
  instruction: "For questions 68–70, choose the best answer A, B, C or D.",
  parent: part3,
});
const part2 = stub({
  appsheet_key: "p2",
  kind: "part",
  title: "Part 2.",
  instruction: "For questions 41–45, fill in each space with the correct form of the word given.",
});

const popup = () => screen.queryByRole("region", { name: "Instructions" });
const column = (name: "part" | "section") =>
  screen.getByTestId("runner-heading-columns").querySelector(`[data-column="${name}"]`)!;

describe("RunnerHeading", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps the part on the left and the section on the right, the part as its title alone", () => {
    render(<RunnerHeading stub={taskOne} />);
    expect(column("part").textContent).toContain("Part 3.");
    expect(column("section").textContent).toContain(taskOne.instruction);
    expect(column("section").textContent).toContain("TASK ONE");
    expect(column("part").textContent).not.toContain("grime");
  });

  it("starts the part's instruction in the left column when there is no section, leaving the right empty", () => {
    render(<RunnerHeading stub={part2} />);
    expect(column("part").textContent).toContain("Part 2.");
    expect(column("part").textContent).toContain("fill in each space");
    expect(column("section").textContent).toBe("");
  });

  it("opens both instructions once on the first page, part first", () => {
    render(<RunnerHeading stub={taskOne} announce />);
    const text = popup()?.textContent ?? "";
    expect(text.indexOf("grime")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("grime")).toBeLessThan(text.indexOf("choose the correct heading"));
  });

  it("doesn't open by itself without announce, or in the editor", () => {
    const { rerender } = render(<RunnerHeading stub={taskOne} />);
    expect(popup()).toBeNull();
    rerender(<RunnerHeading stub={taskOne} announce edit={{ onChange: () => {} }} />);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens again only when the part or section changes", () => {
    const { rerender } = render(<RunnerHeading stub={taskOne} announce />);
    fireEvent.keyDown(document.body, { key: "a" });
    expect(popup()).toBeNull();

    rerender(<RunnerHeading stub={{ ...taskOne }} announce />);
    expect(popup()).toBeNull();

    rerender(<RunnerHeading stub={taskTwo} announce />);
    expect(popup()).not.toBeNull();
    fireEvent.pointerDown(document.body);

    rerender(<RunnerHeading stub={part2} announce />);
    expect(popup()?.textContent).toContain("fill in each space");
  });

  it("closes a reopened popup when the next part has no instruction", () => {
    const bare = stub({ appsheet_key: "p5", kind: "part", title: "Part 5." });
    const { rerender } = render(<RunnerHeading stub={taskOne} announce />);
    expect(popup()).not.toBeNull();
    rerender(<RunnerHeading stub={bare} announce />);
    expect(popup()).toBeNull();
  });

  it.each([
    ["a key", () => fireEvent.keyDown(document.body, { key: "x" })],
    ["a click or answer", () => fireEvent.pointerDown(document.body)],
    ["a wheel turn", () => fireEvent.wheel(document.body)],
    ["a touch drag", () => fireEvent.touchMove(document.body)],
  ])("closes on %s", (_, act) => {
    render(<RunnerHeading stub={taskOne} announce />);
    act();
    expect(popup()).toBeNull();
  });

  it("stays open on mouse movement and on the page's own scroll to top", () => {
    render(<RunnerHeading stub={taskOne} announce />);
    fireEvent.pointerMove(document.body);
    fireEvent.mouseMove(document.body);
    fireEvent.scroll(window);
    expect(popup()).not.toBeNull();

    act(() => vi.advanceTimersByTime(SCROLL_ARM_MS));
    fireEvent.scroll(window);
    expect(popup()).toBeNull();
  });

  it("stays open while the popup itself scrolls", () => {
    render(<RunnerHeading stub={taskOne} announce />);
    act(() => vi.advanceTimersByTime(SCROLL_ARM_MS));
    fireEvent.scroll(popup()!);
    fireEvent.wheel(popup()!);
    expect(popup()).not.toBeNull();
  });

  it("reopens on a click on the bar, and closes on Escape", () => {
    render(<RunnerHeading stub={taskOne} announce />);
    fireEvent.pointerDown(document.body);
    const bar = screen.getByRole("button");
    fireEvent.pointerDown(bar);
    fireEvent.click(bar);
    expect(popup()).not.toBeNull();
    fireEvent.keyDown(bar, { key: "Escape" });
    expect(popup()).toBeNull();
  });
});
