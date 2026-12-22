import { OPTION_TEXT, QUESTION_HEADER, SECTION_MARKER } from "../lib/type-scale";
import { useI18n } from "../../context/I18nContext";
import {
  EditableText,
  PoolAddOption,
  PoolOptionLabel,
  QuestionMarker,
  QuestionSettingsButton,
  useExerciseEditor,
  useMarkerReorderTarget,
  usePoolEdit,
} from "./exercise-edit";
import { cn } from "../../lib/utils";
import type { ExerciseAnswer, ExerciseNode } from "../lib/exercises";
import { optionLetters } from "../lib/option-letters";

// A multiple-matching section: a list of items, each matched to one of a short
// shared set of labels (A-J — speakers, features, categories).
//
// Every item repeats the SAME options, so rendering each as a full MCQ card
// would reprint the whole option list once per question. The paper prints the
// key once and then a letter per item, so that is what this draws: the legend
// at the top, then a compact row of lettered buttons per item.
//
// Underneath, each item is one `mcq` question whose answer is the
// chosen option id. Labels may repeat across items (nothing depletes), which is
// what separates this from a gapped text.
export type MatchingNode = Extract<ExerciseNode, { type: "mcq" }>;

export function MatchingButtons({
  nodes,
  numbers,
  answers,
  onChange,
  mode = "practice",
  showLegend = true,
  narrow = false,
}: {
  nodes: MatchingNode[];
  /** 1-based question number per node. */
  numbers: number[];
  answers: Record<string, ExerciseAnswer>;
  onChange: (nodeId: string, value: ExerciseAnswer) => void;
  mode?: "practice" | "result";
  /**
   * Print the A-J key above the rows.
   *
   * The caller decides with `showMatchingLegend` (`lib/matching-legend.ts`): off
   * only when a passage is showing AND every label is its bare letter, i.e. the
   * passage's own sections are the choices. Everywhere else this is the only
   * place the choices are spelled out, and bare A-J buttons are unanswerable.
   */
  showLegend?: boolean;
  /**
   * Drawn in half the page (a paired task's column): the legend takes one
   * column, and an item keeps its label whole, letting the letters wrap
   * beneath it instead of breaking "Speaker 1" over two lines.
   */
  narrow?: boolean;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const pool = usePoolEdit();
  const reorder = useMarkerReorderTarget();
  // The options are shared; take them from the first item. Letters are the
  // paper's own where the ids carry them ("E for Emma"), else by position.
  const options = nodes[0]?.content.options ?? [];
  const letters = optionLetters(options);
  const letterOf = (index: number) => letters[index];

  return (
    <div className="space-y-4">
      {/* The legend, once — and only when nothing else is printing it. */}
      {showLegend || pool ? (
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className={cn("mb-2", SECTION_MARKER)}>
            {t("exercise.renderer.chooseFrom", "Choose from")}
          </p>
          <div className={cn("grid gap-1.5", !narrow && "sm:grid-cols-2")}>
            {options.map((option, index) => (
              <div key={option.id} className={cn("flex items-start gap-2 leading-6", OPTION_TEXT)}>
                <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-rose-100 text-xs font-extrabold text-rose-700">
                  {letterOf(index)}
                </span>
                <span className="min-w-0 flex-1 text-foreground">
                  <PoolOptionLabel id={option.id} label={option.label} letter={letterOf(index)} row />
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2"><PoolAddOption /></div>
        </div>
      ) : null}

      {/* In edit mode a row's settings menu hangs out of the list, so nothing clips it. */}
      <div className={cn("rounded-2xl border bg-card shadow-sm", !editor && "overflow-hidden")}>
        {nodes.map((node, index) => {
          const raw = answers[node.id];
          const value = typeof raw === "string" ? raw : "";
          const correct = node.content.correct_option_id;
          return (
            <div
              key={node.id}
              {...reorder?.target(node.id)}
              className={cn(
                "flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 last:border-0",
                reorder?.over === node.id && "bg-muted/60 first:rounded-t-2xl last:rounded-b-2xl",
                // The same bars as a question card: red to be removed, yellow no answer yet.
                editor && editor.questionMeta?.(node).discarded && "border-l-4 border-l-error",
                editor && !editor.questionMeta?.(node).discarded && !correct && "border-l-4 border-l-butter-300",
              )}
            >
              <QuestionMarker node={node} number={numbers[index]} />
              <span className={cn("min-w-0 flex-1 text-foreground", QUESTION_HEADER, narrow && "min-w-24")}>
                <EditableText
                  value={node.content.prompt}
                  label={t("exercise.edit.prompt", "Question")}
                  onChange={
                    editor &&
                    ((prompt) =>
                      editor.onNodeChange(node.id, { ...node, content: { ...node.content, prompt } }))
                  }
                />
              </span>
              <div
                role="radiogroup"
                aria-label={t("exercise.renderer.questionNo", "Question {n}", { n: numbers[index] })}
                // `max-w-full`: a `shrink-0` flex item is as wide as all its
                // letters in one line, so with a long key (A-O) the row ran past
                // the card and the last letters were clipped out of reach. Capped
                // at the row's width, the letters wrap onto a second line instead.
                className="flex max-w-full shrink-0 flex-wrap gap-1.5"
              >
                {options.map((option, optionIndex) => {
                  const picked = value === option.id;
                  // In result mode the key is present, so a wrong pick shows as
                  // wrong and the right letter is marked.
                  const isRight = mode === "result" && correct === option.id;
                  const isWrongPick = mode === "result" && picked && !isRight;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      disabled={mode !== "practice"}
                      aria-label={`${numbers[index]}: ${option.label}`}
                      aria-checked={picked}
                      // Each row is an independent single-choice group. Picking
                      // the selected letter again is therefore idempotent; it
                      // must not clear this row, and the same option id may stay
                      // selected on any number of the other rows.
                      onClick={() => {
                        if (!picked) onChange(node.id, option.id);
                      }}
                      className={cn(
                        "grid size-11 place-items-center rounded-xl border-2 md:pointer-fine:size-9 text-sm font-extrabold transition-all duration-150 ease-bounce",
                        mode === "practice" && "hover:-translate-y-0.5",
                        isRight
                          // `mint-700`, not `mint-600`: that shade is not in the
                          // palette, so its utility is never generated and the
                          // letter would be white on nothing. The dark swap is
                          // because 700 is the ramp's light end there.
                          ? "border-mint-700 bg-mint-700 text-white dark:text-mint-bg"
                          : isWrongPick
                            ? "border-error bg-error-bg text-error line-through"
                            : picked
                              ? // In the editor the pick is the answer key, so it reads as correct.
                                editor
                                ? "border-success bg-success text-white shadow-sm"
                                : "border-rose-400 bg-rose-600 text-white shadow-sm"
                              : "border-border bg-card text-foreground hover:border-rose-300",
                      )}
                    >
                      {letterOf(optionIndex)}
                    </button>
                  );
                })}
              </div>
              {/* The question's settings, at the end of its row. */}
              <QuestionSettingsButton node={node} number={numbers[index]} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
