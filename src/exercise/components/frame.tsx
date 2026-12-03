import type { ReactNode } from "react";

import { Badge } from "../../components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { useI18n } from "../../context/I18nContext";
import { valueLabel } from "../i18n";
import type { ExerciseAnswer, ExerciseNode } from "../lib/exercises";
import { formatMarks } from "../lib/grading";
import { questionTypeLabel } from "../lib/section-type";
import { CategoryPill } from "./category-pill";
import { Explanation, explanationOf } from "./explanation";
import { NoAnswerHint, QuestionMarker, QuestionMetaSummary, QuestionNumber, useExerciseEditor, useQuestionNumber } from "./exercise-edit";
import { answerFromKey } from "../lib/answer-key-bridge";
import { cn } from "../../lib/utils";

export type ExerciseMode = "practice" | "review" | "result";

/** Shared prop shape for every exercise sub-renderer. */
export type SubProps<T extends ExerciseNode = ExerciseNode> = {
  node: T;
  mode: ExerciseMode;
  value?: ExerciseAnswer;
  onChange?: (value: ExerciseAnswer) => void;
};

/** The white learner-shell card that wraps every question type (skill pill, title, instruction, points). */
export function Frame({ node, children, mode }: { node: ExerciseNode; children: ReactNode; mode: ExerciseMode }) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  // In edit mode the question is selectable and carries the host's controls.
  const selected = editor?.selectedId === node.id;
  const select = () => (editor && !selected ? editor.onSelect(node.id) : undefined);
  const discarded = Boolean(editor?.questionMeta?.(node).discarded);
  const cardClass = cn(
    "gap-0 border bg-card pt-0 shadow-sm",
    // In edit mode the type, skill and marks menu hangs out of the card.
    editor ? "group/question relative scroll-mt-4" : "overflow-hidden",
    // Quiet: rose is the page's one action (Next), not the card being edited.
    selected && "ring-2 ring-ink-300 ring-offset-2 ring-offset-background",
    // A discarded question stays where it was, faded, until the import saves without it.
    discarded && "opacity-50",
  );
  const number = useQuestionNumber();
  // On hover (or while it is the one being edited) the card shows what its
  // marker holds: type, skill and marks, opening the same fields.
  const hoverMeta = editor ? (
    <div
      className={cn(
        "absolute top-3 right-3 z-10 transition-opacity",
        selected ? "opacity-100" : "opacity-0 group-hover/question:opacity-100 focus-within:opacity-100",
      )}
    >
      <QuestionMetaSummary node={node} />
    </div>
  ) : null;
  // A rooted blank answers `{ root, word }`; only the word is its key.
  const key = editor ? answerFromKey(node) : null;
  const keyed = typeof key === "object" && key !== null && "word" in key ? Boolean(key.word) : Boolean(key);
  const hint = editor ? <NoAnswerHint node={node} keyed={keyed} /> : null;
  // Not while answering: a printed paper names no skill or task type, and the
  // instruction already says what to do.
  const showPill = mode !== "practice";
  const hasText = Boolean(node.title?.trim() || node.instruction?.trim());
  const badge = (
    <Badge variant={mode === "result" ? "secondary" : "outline"}>
      {node.points === 1 ? t("exercise.renderer.pointOne", "1 point") : t("exercise.renderer.pointOther", "{n} points", { n: formatMarks(node.points) })}
    </Badge>
  );
  // The question's number at the card's top left, as one chip everywhere: in
  // edit mode it is also the button holding its type, skill, marks and the
  // host's tools; a student sees the number alone.
  const marker = editor ? (
    <QuestionMarker node={node} number={number} />
  ) : number !== undefined ? (
    <QuestionNumber number={number} />
  ) : null;
  // With no pill and no text the header would be a tinted band holding only
  // the marks, so the marks sit at the top of the question instead.
  if (!showPill && !hasText) {
    return (
      <Card data-question-id={node.id} onFocusCapture={select} onPointerDownCapture={select} className={cardClass}>
        {hoverMeta}
        <CardContent className="p-5 sm:p-7">
          {/* Floated, so the prompt starts beside the number and the options
              below it take the card's full width. */}
          <div className="flow-root">
            {marker ? <div className="float-left mr-3 mb-1">{marker}</div> : null}
            {editor ? null : <div className="float-right mb-2 ml-3">{badge}</div>}
            {hint}
            {children}
            <Explanation text={explanationOf(node.content)} mode={mode} />
          </div>
        </CardContent>
      </Card>
    );
  }
  return (
    // `gap-0 pt-0`: the template's Card spaces its children by 24px and pads its
    // top, which would leave an untinted strip above the header and a gap below it on
    // top of the content's own padding.
    <Card data-question-id={node.id} onFocusCapture={select} onPointerDownCapture={select} className={cardClass}>
      {hoverMeta}
      {/* `flex` spelled out: the template's CardHeader is a grid, where the
          row classes do nothing and the points badge stacks under the pills. */}
      <CardHeader className="flex flex-col gap-4 rounded-t-[inherit] border-b bg-muted/30 pt-5 pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
        {marker}
        <div className="min-w-0 space-y-3">
          {showPill ? (
            <CategoryPill skill={node.skillTag} type={valueLabel(t, questionTypeLabel(node.type))} />
          ) : null}
          {/* Most questions carry no title of their own (the instruction sits on
              the section), and an empty block leaves a blank band above the prompt. */}
          {hasText ? (
            <div>
              {node.title?.trim() ? <CardTitle>{node.title}</CardTitle> : null}
              {node.instruction?.trim() ? (
                <p className="mt-1 text-sm font-semibold text-muted-foreground">{node.instruction}</p>
              ) : null}
            </div>
          ) : null}
        </div>
        </div>
        {editor ? null : badge}
      </CardHeader>
      <CardContent className="p-5 sm:p-7">
        {hint}
        {children}
        {/* Every per-question renderer goes through here, so the explanation is
            drawn once rather than in each of the nine, whatever the question
            type. Practice mode never draws it — see Explanation. */}
        <Explanation text={explanationOf(node.content)} mode={mode} />
      </CardContent>
    </Card>
  );
}
