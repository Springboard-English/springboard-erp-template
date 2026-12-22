import { useState } from "react";
import { Eraser, Pencil } from "lucide-react";

import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { useI18n } from "../../context/I18nContext";
import { cn } from "../../lib/utils";
import {
  answerSpan,
  DELETE_FIX,
  fixAccepted,
  isDeletionKey,
  markSpan,
  pickMatchesMark,
  spanAnswerFields,
  toggleSpanWord,
  type WordSpan,
} from "../lib/error-correction";
import { answerRecord, type ExerciseNode } from "../lib/exercises";
import { EXAM_FIELD_PROPS } from "../lib/exam-field";

import { ClickableSentence } from "./clickable-sentence";
import { Frame, type SubProps } from "./frame";
import { AnswerStack } from "./answer-stack";
import { EditableText, useNodeEdit } from "./exercise-edit";

// Error identification & correction. The student selects the wrong word or
// words in an unmarked sentence (identification) and types the fix
// (correction). The answer is `{ pick, pick_end, fix }` — the selection's start
// and end offsets, stored as strings so they fit ExerciseAnswer's
// Record<string, string>. Grading (server and the mirrored `isCorrectAnswer`)
// compares them to the marked span; nothing here matches before/after context.
type ErrorNode = Extract<ExerciseNode, { type: "error-correction" }>;

export function ErrorCorrection({ node, mode, value, onChange }: SubProps<ErrorNode>) {
  const { t } = useI18n();
  const edit = useNodeEdit(node);
  const [editingSentence, setEditingSentence] = useState(false);
  const sentence = node.content.sentence;
  const record = answerRecord(value);
  const picked = answerSpan(sentence, record);
  const fix = record.fix ?? "";

  // Present only when the reader is allowed the key (teacher / gated result).
  const { error, error_offset, accepted_answers, case_sensitive } = node.content;
  const marked = markSpan(sentence, error_offset, error);
  const pickOk = pickMatchesMark(record, error_offset, error);
  const fixOk =
    accepted_answers !== undefined &&
    fixAccepted(record.fix, accepted_answers, { caseSensitive: case_sensitive });
  // The Delete toggle stands in for typing: on, the fix is an explicit "".
  const deleting = record.fix === DELETE_FIX;

  // `fix: null` drops the fix; DELETE_FIX ("") is kept, as the delete itself.
  const emit = (next: { pick?: WordSpan | null; fix?: string | null }) => {
    const nextPick = next.pick !== undefined ? next.pick : picked;
    const nextFix = next.fix !== undefined ? next.fix : record.fix;
    const merged: Record<string, string> = spanAnswerFields(nextPick);
    if (nextFix !== null && nextFix !== undefined) merged.fix = nextFix;
    onChange?.(merged);
  };

  const showResult = mode === "result" && marked !== null;

  return (
    <Frame node={node} mode={mode}>
      <div className="space-y-5">
        {edit && editingSentence ? (
          // The sentence typed in place of the clickable one; Done brings the words back.
          <p className="text-[17px] font-semibold leading-9">
            <EditableText
              value={sentence}
              label={t("exercise.edit.sentence", "Sentence")}
              onChange={(next) => {
                const at = node.content.error ? next.indexOf(node.content.error) : -1;
                edit({ sentence: next, error_offset: at >= 0 ? at : undefined, ...(at >= 0 ? {} : { error: undefined }) });
              }}
            />
          </p>
        ) : (
        <ClickableSentence
          sentence={sentence}
          selected={mode === "result" ? null : picked}
          disabled={mode !== "practice"}
          onSelect={(offset) => emit({ pick: toggleSpanWord(sentence, picked, offset) })}
          // Green marks what was actually wrong; red marks a wrong pick.
          runs={
            showResult && marked
              ? [
                  {
                    span: marked,
                    className: "bg-success-bg font-extrabold text-mint-700",
                  },
                  ...(picked && !pickOk
                    ? [{ span: picked, className: "bg-error-bg text-error line-through decoration-2" }]
                    : []),
                ]
              : undefined
          }
        />
        )}
        {edit ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditingSentence((v) => !v)}>
            <Pencil className="size-4" />
            {editingSentence ? t("exercise.edit.done", "Done") : t("exercise.edit.editSentence", "Edit Sentence")}
          </Button>
        ) : null}
        {mode === "practice" ? (
          <p className="text-xs font-bold text-muted-foreground">
            {t("exercise.renderer.mistakeHint", "A mistake can be more than one word — click the next word to add it.")}
          </p>
        ) : null}

        <div className="space-y-1.5">
          <p className="text-xs font-extrabold text-muted-foreground">
            {t("exercise.renderer.yourCorrection", "Your correction")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
          <AnswerStack node={node} className="w-full max-w-xs">
          <Input
            {...EXAM_FIELD_PROPS}
            value={deleting ? t("exercise.renderer.deleted", "Delete these words") : fix}
            placeholder={node.content.placeholder ?? t("exercise.renderer.typeCorrection", "Type the correction")}
            disabled={mode !== "practice"}
            // Read-only, not disabled, so the editor's answer stack still opens on it.
            readOnly={deleting}
            onChange={(event) => emit({ fix: event.target.value || null })}
            className={cn(
              "w-full font-bold",
              deleting && "italic",
              showResult && (fixOk ? "border-success bg-success-bg text-mint-700" : "border-error bg-error-bg text-error"),
            )}
          />
          </AnswerStack>
          {mode === "practice" ? (
            // Some mistakes are fixed by removing the words, which has nothing to type.
            <Button
              type="button"
              variant={deleting ? "default" : "outline"}
              size="sm"
              aria-pressed={deleting}
              onClick={() => emit({ fix: deleting ? null : DELETE_FIX })}
            >
              <Eraser className="size-4" />
              {t("exercise.renderer.deleteWords", "Delete")}
            </Button>
          ) : null}
          </div>
        </div>

        {showResult ? (
          <div className="space-y-1 border-t pt-4 text-sm font-extrabold">
            <p className={pickOk ? "text-mint-700" : "text-error"}>
              {pickOk
                ? t("exercise.renderer.rightWords", "You identified the right words.")
                : t("exercise.renderer.errorWas", "The error was “{error}”.", { error: error ?? "" })}
            </p>
            <p className={fixOk ? "text-mint-700" : "text-error"}>
              {fixOk
                ? t("exercise.renderer.correctionAccepted", "Your correction is accepted.")
                : accepted_answers !== undefined && isDeletionKey(accepted_answers)
                  ? t("exercise.renderer.expectedDelete", "Expected: delete these words")
                  : t("exercise.renderer.expected", "Expected: {answer}", { answer: accepted_answers?.[0] ?? "" })}
            </p>
          </div>
        ) : null}
      </div>
    </Frame>
  );
}
