import { OPTION_TEXT } from "../lib/type-scale";
import { cn } from "../../lib/utils";
import type { ExerciseNode } from "../lib/exercises";
import { promptDensity, promptTextClass } from "../lib/prompt-scale";

import { Frame, type SubProps } from "./frame";
import { EditableText, useExerciseEditor, useNodeEdit } from "./exercise-edit";
import { useI18n } from "../../context/I18nContext";

// true-false-not-given: one statement, three fixed choices. The passage the
// statement is judged against lives on the question's collection (its
// section) and is rendered by the collection context panel, not here.
type TfngNode = Extract<ExerciseNode, { type: "true-false-not-given" }>;

const CHOICES = [
  { value: "true", label: "True" },
  { value: "false", label: "False" },
  { value: "not-given", label: "Not Given" },
] as const;

export function TrueFalse({ node, mode, value, onChange }: SubProps<TfngNode>) {
  const editor = useExerciseEditor();
  const { t } = useI18n();
  const edit = useNodeEdit(node);
  const chosen = typeof value === "string" ? value : "";
  const pick = (next: string) => {
    if (mode === "result") return;
    onChange?.(next);
  };
  return (
    <Frame node={node} mode={mode}>
      <p
        className={cn(
          promptTextClass(promptDensity(node.content.statement)),
          "text-foreground",
        )}
      >
        <EditableText
          value={node.content.statement}
          onChange={edit && ((next) => edit({ statement: next }))}
          label={t("exercise.edit.statement", "Statement")}
        />
      </p>
      <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
        {CHOICES.map((choice) => {
          const selected = chosen === choice.value;
          const isCorrect =
            node.content.answer !== undefined && choice.value === node.content.answer;
          const showResult = mode === "result";
          return (
            <button
              key={choice.value}
              type="button"
              onClick={() => pick(choice.value)}
              className={cn(
                "rounded-sm border-2 px-4 py-3 transition-all duration-200 ease-bounce", OPTION_TEXT,
                selected
                  ? // In the editor the pick is the answer key, so it reads as correct.
                    editor
                    ? "border-success bg-success-bg text-success"
                    : "border-rose-500 bg-rose-50 text-rose-700"
                  : "border-border text-foreground hover:border-rose-300 hover:-translate-y-0.5",
                showResult && isCorrect && "border-success bg-success-bg",
                showResult && selected && !isCorrect && "border-error bg-error-bg",
                mode === "result" && "cursor-default hover:translate-y-0",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </Frame>
  );
}
