import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ExerciseNode } from "../index";
import { AcceptedAnswers } from "./question-settings-fields";

type Node = Parameters<typeof AcceptedAnswers>[0]["node"];

/** An error correction whose key lists `accepted`. */
const node = (accepted: string[]): Node =>
  ({
    id: "e1",
    type: "error-correction",
    skillTag: "vocab-grammar",
    title: "",
    instruction: "",
    points: 1,
    content: { sentence: "She but went.", placeholder: "", error: "but", error_offset: 4, accepted_answers: accepted },
  }) as unknown as Node;

/** The accepted answers `onChange` last wrote. */
const written = (onChange: ReturnType<typeof vi.fn>) =>
  (onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as ExerciseNode & { content: { accepted_answers: string[] } }).content
    .accepted_answers;

describe("AcceptedAnswers on an error correction", () => {
  it("adds a blank row without writing a stray \"\" into the key", () => {
    const onChange = vi.fn();
    render(<AcceptedAnswers node={node(["has"])} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /add accepted answer/i }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("writes \"\" when deleting the words is right, and drops it again", () => {
    const onChange = vi.fn();
    const { rerender } = render(<AcceptedAnswers node={node(["has"])} onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /deleting these words/i }));
    expect(written(onChange)).toEqual(["", "has"]);
    rerender(<AcceptedAnswers node={node(["", "has"])} onChange={onChange} />);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    fireEvent.click(screen.getByRole("checkbox", { name: /deleting these words/i }));
    expect(written(onChange)).toEqual(["has"]);
  });

  it("keeps the delete sign when a word row is cleared", () => {
    const onChange = vi.fn();
    render(<AcceptedAnswers node={node(["", "has"])} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue("has"), { target: { value: "" } });
    expect(written(onChange)).toEqual([""]);
  });

  it("keeps a cleared row in place, so typing on doesn't edit the next word", () => {
    const onChange = vi.fn();
    const { rerender } = render(<AcceptedAnswers node={node(["has", "had"])} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue("has"), { target: { value: "" } });
    expect(written(onChange)).toEqual(["had"]);
    rerender(<AcceptedAnswers node={node(["had"])} onChange={onChange} />);
    const boxes = screen.getAllByRole("textbox") as HTMLInputElement[];
    expect(boxes.map((box) => box.value)).toEqual(["", "had"]);
  });
});
