import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ExerciseAnswer } from "../lib/exercises";
import { DELETE_FIX } from "../lib/error-correction";
import { ErrorHuntSection } from "./error-hunt-section";

type HuntNode = Parameters<typeof ErrorHuntSection>[0]["nodes"][number];

const PASSAGE = ["She but went home. They goes there."];
const hunt = (id: string): HuntNode =>
  ({
    id,
    type: "error-correction",
    skillTag: "vocab-grammar",
    title: "",
    instruction: "",
    points: 1,
    content: { sentence: "", placeholder: "" },
  }) as unknown as HuntNode;

/** Renders two hunt rows holding `answers`, with `onChange` spied. */
function renderHunt(answers: Record<string, ExerciseAnswer>) {
  const onChange = vi.fn();
  render(
    <ErrorHuntSection passage={PASSAGE} nodes={[hunt("a"), hunt("b")]} numbers={[1, 2]} answers={answers} onChange={onChange} />,
  );
  return onChange;
}

/** The eraser of mistake `n`. */
const eraser = (n: number) => screen.getAllByTitle(/fix it by deleting these words/i)[n - 1];

describe("ErrorHuntSection's Delete toggle", () => {
  it("stores an explicit empty fix and keeps the marked words", () => {
    const onChange = renderHunt({ a: { pick: "4", pick_end: "7" } });
    fireEvent.click(eraser(1));
    expect(onChange).toHaveBeenCalledWith("a", { pick: "4", pick_end: "7", fix: DELETE_FIX });
  });

  it("drops the fix when pressed again", () => {
    const onChange = renderHunt({ a: { pick: "4", pick_end: "7", fix: DELETE_FIX } });
    expect(eraser(1).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(eraser(1));
    expect(onChange).toHaveBeenCalledWith("a", { pick: "4", pick_end: "7" });
  });

  it("drops the fix when the typed box is cleared, so it is not a delete", () => {
    const onChange = renderHunt({ a: { pick: "4", pick_end: "7", fix: "and" } });
    fireEvent.change(screen.getByDisplayValue("and"), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith("a", { pick: "4", pick_end: "7" });
  });
});
