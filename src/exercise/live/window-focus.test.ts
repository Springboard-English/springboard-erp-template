import { afterEach, describe, expect, it, vi } from "vitest";

import { watchExamFocus } from "./window-focus";

describe("watchExamFocus", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("reads focus after a blur settles, and keeps reading while focus is in a frame", () => {
    vi.useFakeTimers();
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    const onChange = vi.fn();
    const stop = watchExamFocus(onChange);

    vi.spyOn(document, "activeElement", "get").mockReturnValue(frame);
    window.dispatchEvent(new Event("blur"));
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    // Nothing reaches the page from inside the frame, so it polls.
    vi.advanceTimersByTime(3000);
    expect(onChange).toHaveBeenCalledTimes(4);

    stop();
    vi.advanceTimersByTime(3000);
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it("stops polling once focus is back in the page", () => {
    vi.useFakeTimers();
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    const active = vi.spyOn(document, "activeElement", "get").mockReturnValue(frame);
    const onChange = vi.fn();
    const stop = watchExamFocus(onChange);
    window.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(1000);
    expect(onChange).toHaveBeenCalledTimes(2);

    active.mockReturnValue(document.body);
    vi.advanceTimersByTime(1000);
    vi.advanceTimersByTime(5000);
    expect(onChange).toHaveBeenCalledTimes(3);
    stop();
  });
});
