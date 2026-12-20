import { PASSAGE_TEXT_INLINE, SECTION_MARKER } from "../lib/type-scale";
import { Eraser, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Input } from "../../components/ui/input";
import { useI18n } from "../../context/I18nContext";
import { cn } from "../../lib/utils";
import {
  answerSpan,
  DELETE_FIX,
  pickMatchesMark,
  spanAnswerFields,
  spanText,
} from "../lib/error-correction";
import {
  editHuntRun,
  huntMarks,
  huntRuns,
  initialActiveRow,
  labelsByParagraphOffset,
  markFromParagraph,
  pickParagraphWord,
} from "../lib/error-hunt";
import { joinPassage, typedParagraphs } from "../lib/passage";
import {
  answerRecord,
  type ExerciseAnswer,
  type ExerciseNode,
} from "../lib/exercises";
import { EXAM_FIELD_PROPS } from "../lib/exam-field";
import { ClickableSentence, type HighlightRun } from "./clickable-sentence";
import { EditableText, QuestionMarker, QuestionSettingsButton, useExerciseEditor } from "./exercise-edit";
import { PassageCardHeader, type PassageOwner } from "./passage-card-header";
import { Button } from "../../components/ui/button";
import { AnswerStack } from "./answer-stack";

// A paragraph-wide error hunt as the STUDENT sits it: "the passage below
// contains FIVE mistakes — underline them and write their correct forms."
//
// The paper gives one passage and a numbered box per mistake, and that is what
// this draws — the same paragraph the teacher's review (ErrorHuntReview) shows,
// rather than one card per question each repeating a single sentence.
//
// The numbered row says which mistake; the click says where. Any word in the
// passage can go in any row: a row is not tied to the sentence its question was
// stored with. Answers stay per question,
// `{ pick, pick_end, fix }`, with the selection's offsets into the JOINED
// passage: the same integers the review stores as `error_offset` (and
// `error_offset + error.length`) and the API grades against.
// `lib/error-hunt.ts` holds the rules, so they are tested without a DOM.

export type ErrorHuntNode = Extract<ExerciseNode, { type: "error-correction" }>;

/** The hunt as a student sits it; in edit mode its text is also typed into. */
export function ErrorHuntSection({
  editKey,
  passage,
  nodes,
  numbers,
  answers,
  onChange,
  mode = "practice",
  title = null,
  owner,
  headerAction,
}: {
  /** The passage's title, in its card's top bar like every passage's. */
  title?: string | null;
  /** The section the passage belongs to, for the editor's label and title edits. */
  owner?: PassageOwner;
  /** The card's own controls, such as the editor's "Edit passage". */
  headerAction?: ReactNode;
  /** The section's passage — the paragraph the mistakes are hidden in. */
  passage: string[] | null;
  nodes: ErrorHuntNode[];
  /** 1-based question number per node, as the paper numbers them. */
  numbers: number[];
  answers: Record<string, ExerciseAnswer>;
  onChange: (nodeId: string, value: ExerciseAnswer) => void;
  mode?: "practice" | "result";
  /**
   * The section's key in edit mode: the text between the marked mistakes is
   * typed into in place, and a row's number arms clicking words to mark them.
   */
  editKey?: string;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const editing = Boolean(editor && editKey && mode === "practice");
  // Edit mode: a row's number was pressed, so the passage takes clicks on words
  // (as a student's does) rather than typing, until Done.
  const [marking, setMarking] = useState(false);
  const text = joinPassage(passage);
  // The row the student chose. Null until they choose one, which reads as "the
  // first row still missing a word".
  const [activeRowId, setActiveRowId] = useState<string | null>(null);

  const answerOf = (node: ErrorHuntNode) => answerRecord(answers[node.id]);

  const pickedSpans = nodes.map((node) => answerSpan(text, answerOf(node)));
  const labels = labelsByParagraphOffset(text, pickedSpans, numbers);

  // In result mode the key is present, so the right answers can be shown too.
  const { marks } = huntMarks(
    text,
    nodes.map((node) => node.content),
  );
  // A row is right when its selection is exactly its own question's mistake.
  const rowCorrect = nodes.map((node) =>
    pickMatchesMark(answerOf(node), node.content.error_offset, node.content.error),
  );

  const chosen = nodes.findIndex((node) => node.id === activeRowId);
  const activeIndex = chosen >= 0 ? chosen : initialActiveRow(pickedSpans);

  // Each row's pick is one block, coloured by its row; in result mode a
  // mistake nobody picked follows the picks. The active row is a shade deeper.
  const runs: HighlightRun[] = [];
  pickedSpans.forEach((span, row) => {
    if (span === null) return;
    runs.push({
      span,
      className:
        mode === "result"
          ? rowCorrect[row]
            ? "bg-mint-bg font-extrabold text-mint-700"
            : "bg-rose-100 font-extrabold text-rose-700 line-through"
          : cn(
              "font-extrabold text-lav-700",
              row === activeIndex ? "bg-lav-300" : "bg-lav-bg",
            ),
    });
  });
  if (mode === "result") {
    for (const mark of marks) {
      runs.push({
        span: mark.span,
        className: "bg-butter-bg font-bold text-ink-700",
      });
    }
  }

  const pickWord = (paragraphOffset: number) => {
    if (mode !== "practice" || !nodes[activeIndex]) return;
    const { changes, nextActive } = pickParagraphWord(
      text,
      pickedSpans,
      activeIndex,
      paragraphOffset,
    );
    for (const change of changes) {
      const node = nodes[change.row];
      const { fix } = answerOf(node);
      // The typed correction stays whatever happens to the words.
      // An explicit "" is the Delete toggle's fix, so it survives a new pick.
      const next = { ...spanAnswerFields(change.span), ...(fix !== undefined ? { fix } : {}) };
      onChange(node.id, Object.keys(next).length ? next : null);
    }
    setActiveRowId(nodes[nextActive]?.id ?? null);
  };

  /**
   * One stretch of unmarked text retyped. Every mark after it moves with the
   * text, and each question's stored offset and sentence follow, so marked
   * mistakes keep pointing at their words.
   */
  const retype = (run: { start: number; end: number }, value: string) => {
    if (!editor || !editKey) return;
    const next = editHuntRun(text, pickedSpans, run, value);
    editor.onPassageChange(editKey, typedParagraphs(next.text));
    nodes.forEach((node, row) => {
      const span = next.picked[row];
      if (!span) return;
      const sentence = markFromParagraph(next.text, span)?.sentence ?? node.content.sentence;
      if (span.start === node.content.error_offset && sentence === node.content.sentence) return;
      editor.onNodeChange(node.id, {
        ...node,
        content: { ...node.content, error_offset: span.start, error: spanText(next.text, span), sentence },
      });
    });
  };
  const runsToType = editing && !marking ? huntRuns(text.length, pickedSpans) : null;
  const markRow = (row: number) => {
    setActiveRowId(nodes[row]?.id ?? null);
    setMarking(true);
  };

  return (
    <div className="space-y-4">
      {/* The same passage card as every passage: its title and controls in
          the top bar, the clickable text inside. */}
      <div className="rounded-2xl border bg-card shadow-sm">
        <PassageCardHeader title={title} owner={owner}>
          {marking ? (
            <Button type="button" size="sm" onClick={() => setMarking(false)}>
              {t("exercise.edit.done", "Done")}
            </Button>
          ) : (
            headerAction
          )}
        </PassageCardHeader>
        <div className="p-4 sm:p-5">
        {marking ? (
          <p className={cn("mb-3", SECTION_MARKER)}>
            {t("exercise.edit.huntMarking", "Click the words of mistake {n} in the passage.", { n: numbers[activeIndex] })}
          </p>
        ) : null}
        {/* Edit mode, not marking: the unmarked text typed in place, each
            mistake a chip that arms marking its row. */}
        {runsToType ? (
          <p className={cn("whitespace-pre-wrap", PASSAGE_TEXT_INLINE)}>
            {runsToType.map((run, i) =>
              run.kind === "text" ? (
                <EditableText
                  key={i}
                  value={text.slice(run.start, run.end)}
                  multiline
                  label={t("exercise.edit.passageText", "Passage text")}
                  // Between two marks an empty stretch prints nothing.
                  placeholder={runsToType.length > 1 ? "" : undefined}
                  onChange={(value) => retype(run, value)}
                />
              ) : (
                <button
                  key={i}
                  type="button"
                  onClick={() => markRow(run.row)}
                  aria-label={t("exercise.renderer.mistakeNo", "Mistake {n}", { n: numbers[run.row] })}
                  className="rounded-md bg-lav-bg px-1 font-extrabold text-lav-700 box-decoration-clone hover:bg-lav-300"
                >
                  {text.slice(run.start, run.end)}
                  <sup className="ml-0.5 inline-block rounded bg-lav-500 px-1 text-xs leading-4 font-extrabold text-white">
                    {numbers[run.row]}
                  </sup>
                </button>
              ),
            )}
          </p>
        ) : null}
        {editing ? null : (
          <p className={cn("mb-3", SECTION_MARKER)}>
            {mode === "practice" ? (
              <>
                {t("exercise.renderer.huntInstruction", "Click the {n} mistakes in the passage — click the next word to add it to a mistake · marking", { n: nodes.length })}{" "}
                <span className="text-lav-700">{numbers[activeIndex]}</span>
              </>
            ) : (
              t("exercise.renderer.thePassage", "The passage")
            )}
          </p>
        )}
        {runsToType ? null : (
          <ClickableSentence
            sentence={text}
            selected={null}
            disabled={mode !== "practice"}
            onSelect={pickWord}
            className={PASSAGE_TEXT_INLINE}
            wordBadge={(paragraphOffset) => labels.get(paragraphOffset)}
            runs={runs}
          />
        )}
        </div>
      </div>

      <div className="space-y-2">
        {nodes.map((node, index) => {
          const record = answerOf(node);
          const span = pickedSpans[index];
          const word = span === null ? "" : spanText(text, span);
          const isActive = mode === "practice" && index === activeIndex;
          return (
            <div
              key={node.id}
              className={cn(
                "flex flex-wrap items-center gap-3 rounded-2xl border-2 p-3 transition-colors md:flex-nowrap",
                isActive ? "border-lav-300 bg-lav-bg/40" : "border-border bg-card",
              )}
            >
              {editor && mode === "practice" ? (
                // In edit mode the number is the question's marker: its type
                // and marks, and marking its words in the passage.
                <QuestionMarker
                  node={node}
                  number={numbers[index]}
                  active={isActive && marking}
                  extra={(close: () => void) => (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        close();
                        // While its text is typed into, marking takes over the
                        // passage; otherwise a click on a word answers the row.
                        if (editing) markRow(index);
                        else setActiveRowId(node.id);
                      }}
                    >
                      {t("exercise.edit.markWords", "Mark Its Words in the Passage")}
                    </Button>
                  )}
                />
              ) : (
              <button
                type="button"
                disabled={mode !== "practice"}
                aria-pressed={isActive}
                aria-label={t("exercise.renderer.mistakeNo", "Mistake {n}", { n: numbers[index] })}
                onClick={() => setActiveRowId(node.id)}
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-lg text-xs font-extrabold transition-colors md:pointer-fine:size-9",
                  isActive
                    ? "bg-lav-500 text-white"
                    : "bg-muted text-ink-700 enabled:hover:bg-lav-bg",
                )}
              >
                {numbers[index]}
              </button>
              )}
              <span
                className={cn(
                  "min-w-[6rem] shrink-0 rounded-lg px-2 py-1 text-sm font-extrabold",
                  word
                    ? "bg-muted text-ink-700 line-through"
                    : mode === "practice"
                      ? "border border-dashed border-lav-300 text-lav-700"
                      : "text-muted-foreground",
                )}
              >
                {word ||
                  (mode !== "practice"
                    ? "—"
                    : isActive
                      ? t("exercise.renderer.clickWord", "click a word")
                      : t("exercise.renderer.needsWord", "needs a word"))}
              </span>
              <span className="shrink-0 text-muted-foreground max-md:hidden">→</span>
              {/* Below md the fix box is a line of its own, after the row's buttons. */}
              <div className="min-w-0 flex-1 max-md:order-last max-md:basis-full">
              <AnswerStack node={node} className="min-w-0 flex-1">
                <Input
                  {...EXAM_FIELD_PROPS}
                  value={
                    record.fix === DELETE_FIX
                      ? t("exercise.renderer.deleted", "Delete these words")
                      : (record.fix ?? "")
                  }
                  disabled={mode !== "practice"}
                  // Read-only, not disabled, so the editor's answer stack still opens on it.
                  readOnly={record.fix === DELETE_FIX}
                  placeholder={t("exercise.renderer.correctForm", "Correct form")}
                  onFocus={() => setActiveRowId(node.id)}
                  onChange={(event) => {
                    // Clearing the box drops the fix: an empty one is the Delete toggle's.
                    const next: Record<string, string> = { ...record, fix: event.target.value };
                    if (!event.target.value) delete next.fix;
                    onChange(node.id, next);
                  }}
                  className="h-11 w-full"
                />
              </AnswerStack>
              </div>
              {mode === "practice" && (
                // Some mistakes are fixed by removing the words, which has nothing to type.
                <button
                  type="button"
                  aria-pressed={record.fix === DELETE_FIX}
                  aria-label={t("exercise.renderer.deleteMistake", "Delete the words of mistake {n}", { n: numbers[index] })}
                  title={t("exercise.renderer.deleteWordsHint", "Fix it by deleting these words")}
                  onClick={() => {
                    const next: Record<string, string> = { ...record };
                    if (record.fix === DELETE_FIX) delete next.fix;
                    else next.fix = DELETE_FIX;
                    // The active row stays where it is: a filled row has moved it on.
                    onChange(node.id, next);
                  }}
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-lg transition-colors max-md:ml-auto md:pointer-fine:size-9",
                    record.fix === DELETE_FIX
                      ? "bg-lav-500 text-white"
                      : "text-muted-foreground hover:bg-lav-bg hover:text-lav-700",
                  )}
                >
                  <Eraser className="size-4" />
                </button>
              )}
              {/* The question's settings, before the row's clear. */}
              {editor && mode === "practice" ? <QuestionSettingsButton node={node} number={numbers[index]} /> : null}
              {mode === "practice" && (
                // Clears the whole row, word and correction, and leaves it active
                // for the next click. Hidden (not removed) on an empty row so the
                // correction boxes stay aligned down the list.
                <button
                  type="button"
                  aria-label={t("exercise.renderer.clearMistake", "Clear mistake {n}", { n: numbers[index] })}
                  title={t("exercise.renderer.clearAnswer", "Clear this answer")}
                  disabled={!word && record.fix === undefined}
                  onClick={() => {
                    onChange(node.id, null);
                    setActiveRowId(node.id);
                  }}
                  className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground md:pointer-fine:size-9 transition-colors hover:bg-rose-100 hover:text-rose-700 disabled:invisible"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
