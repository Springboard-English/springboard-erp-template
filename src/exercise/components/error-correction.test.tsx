import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DELETE_FIX } from "../lib/error-correction";
import { ErrorCorrection } from "./error-correction";

type Props = Parameters<typeof ErrorCorrection>[0];

const node = {
  id: "e1",
  type: "error-correction",
  skillTag: "vocab-grammar",
  title: "",
  instruction: "",
  points: 1,
  content: { sentence: "She but went home.", placeholder: "Type the correction" },
} as unknown as Props["node"];

/** Renders a practice question holding `value`, with `onChange` spied. */
function renderWith(value: Record<string, string>) {
  const onChange = vi.fn();
  render(<ErrorCorrection node={node} mode="practice" value={value} onChange={onChange} />);
  return onChange;
}

describe("ErrorCorrection's Delete toggle", () => {
  it("stores the delete sign and keeps the marked words", () => {
    const onChange = renderWith({ pick: "4", pick_end: "7" });
    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    expect(onChange).toHaveBeenCalledWith({ pick: "4", pick_end: "7", fix: DELETE_FIX });
  });

  it("clears the fix when pressed again", () => {
    const onChange = renderWith({ pick: "4", pick_end: "7", fix: DELETE_FIX });
    const toggle = screen.getByRole("button", { name: /delete/i });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith({ pick: "4", pick_end: "7" });
  });

  it("leaves a typed word that starts like a delete word editable", () => {
    renderWith({ pick: "4", pick_end: "7", fix: "omit" });
    expect(screen.getByRole("button", { name: /delete/i }).getAttribute("aria-pressed")).toBe("false");
    expect((screen.getByDisplayValue("omit") as HTMLInputElement).disabled).toBe(false);
  });

  it("drops the fix when the typed box is cleared, so it is not a delete", () => {
    const onChange = renderWith({ pick: "4", pick_end: "7", fix: "a" });
    fireEvent.change(screen.getByDisplayValue("a"), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith({ pick: "4", pick_end: "7" });
  });

  it("keeps the delete when the marked words change", () => {
    const onChange = renderWith({ pick: "4", pick_end: "7", fix: DELETE_FIX });
    fireEvent.click(screen.getByText("She"));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fix: DELETE_FIX }));
  });
});
