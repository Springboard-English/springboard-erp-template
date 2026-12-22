import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ExerciseNode } from "../lib/exercises";
import { AnswerStack } from "./answer-stack";
import { ExerciseEditProvider } from "./exercise-edit";

type Node = Parameters<typeof AnswerStack>[0]["node"];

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

/** Renders the stack in edit mode, with the editor's writes spied. */
function renderStack(accepted: string[]) {
  const onNodeChange = vi.fn();
  render(
    <ExerciseEditProvider editor={{ onNodeChange } as never}>
      <AnswerStack node={node(accepted)}>
        <input aria-label="box" />
      </AnswerStack>
    </ExerciseEditProvider>,
  );
  fireEvent.focus(screen.getByLabelText("box"));
  return onNodeChange;
}

/** The accepted answers the editor last wrote. */
const written = (onNodeChange: ReturnType<typeof vi.fn>) =>
  (onNodeChange.mock.calls[onNodeChange.mock.calls.length - 1][1] as ExerciseNode & {
    content: { accepted_answers: string[] };
  }).content.accepted_answers;

describe("AnswerStack on an error correction", () => {
  it("adds a blank line without writing a stray \"\" into the key", () => {
    const onNodeChange = renderStack(["has"]);
    fireEvent.click(screen.getByRole("button", { name: /add another/i }));
    expect(onNodeChange).not.toHaveBeenCalled();
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("offers no further answer before a first one", () => {
    renderStack([]);
    expect(screen.queryByRole("button", { name: /add another/i })).toBeNull();
  });

  it("keeps the delete sign when the stack closes", () => {
    const onNodeChange = renderStack(["", "has"]);
    fireEvent.blur(screen.getByLabelText("box"));
    expect(onNodeChange).not.toHaveBeenCalled();
  });

  it("keeps a \"\" among the further answers when another is edited", () => {
    const onNodeChange = renderStack(["has", "", "had"]);
    fireEvent.change(screen.getByDisplayValue("had"), { target: { value: "hads" } });
    expect(written(onNodeChange)).toEqual(["has", "", "hads"]);
  });

  it("keeps a cleared line in place", () => {
    const onNodeChange = renderStack(["has", "had", "have"]);
    fireEvent.change(screen.getByDisplayValue("had"), { target: { value: "" } });
    expect(written(onNodeChange)).toEqual(["has", "have"]);
  });
});
