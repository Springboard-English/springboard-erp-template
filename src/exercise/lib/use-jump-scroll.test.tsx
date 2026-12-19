import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useJumpScroll } from "./use-jump-scroll";

describe("useJumpScroll", () => {
  let scrolled: string[];

  beforeEach(() => {
    scrolled = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 1;
    });
    for (const id of ["q1", "q2"]) {
      const card = document.createElement("div");
      card.dataset.questionId = id;
      card.scrollIntoView = () => scrolled.push(id);
      document.body.appendChild(card);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("scrolls nothing until a jump", () => {
    const { rerender } = renderHook(() => useJumpScroll());
    rerender();
    expect(scrolled).toEqual([]);
  });

  it("scrolls the jumped-to question, and again on a repeat jump", () => {
    const { result } = renderHook(() => useJumpScroll());
    act(() => result.current("q2"));
    act(() => result.current("q2"));
    expect(scrolled).toEqual(["q2", "q2"]);
  });

  it("does not scroll again on a later render, such as a page turn", () => {
    const { result, rerender } = renderHook(() => useJumpScroll());
    act(() => result.current("q1"));
    rerender();
    rerender();
    expect(scrolled).toEqual(["q1"]);
  });
});
