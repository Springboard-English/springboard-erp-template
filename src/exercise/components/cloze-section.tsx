import { PASSAGE_TEXT_INLINE, SECTION_MARKER } from "../lib/type-scale";
import { X } from "lucide-react";
import { useState } from "react";

import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";

// The "nothing chosen" item: a select item can't carry an empty value.
const NO_OPTION = "__none__";
import { useI18n } from "../../context/I18nContext";
import { cn } from "../../lib/utils";
import { GAP_TOKEN_SOURCE } from "../lib/gap-token";
import { AnswerStack } from "./answer-stack";
import {
  rootedAnswer,
  rootedValue,
  type ExerciseAnswer,
  type ExerciseNode,
} from "../lib/exercises";
import { optionLetters } from "../lib/option-letters";
import { EXAM_FIELD_PROPS } from "../lib/exam-field";

import { RootPick } from "./root-pick";
import { EditableText, QuestionMarker, useExerciseEditor } from "./exercise-edit";
import { PassageCardHeader } from "./passage-card-header";
import { Button } from "../../components/ui/button";
import { gapIntoWord, gapOntoWord, gapPieces, moveGap, piecesText } from "../lib/gap-move";
import { countGapTokens } from "../lib/gap-token";
import { splitPassage } from "../lib/passage";

// A run of gap-filling questions rendered as ONE cloze paragraph, with each
// question's input dropped inline where its blank belongs.
//
// The full paragraph is the section's own passage (the summary/cloze text) —
// which carries the words BETWEEN the blanks that a bare before/after pair would
// lose. Each question's `before`/`after` only ANCHORS its input into that
// passage, best-effort:
//   1. find `before` (place the input right after it, skipping the printed ____),
//   2. else find `after` (place the input right before it),
// each tried with progressively shorter fragments (the words nearest the blank)
// so a near-miss still lands. Only a gap that matches NEITHER before nor after
// falls back to a stacked row in a dedicated section. With no passage at all we
// reconstruct the text from the before/after pairs.
// A gap-family blank (the student types) OR a guided-cloze blank (the student
// picks from options printed for THAT blank). Both live inside one passage and
// need the same placement, which is the hard part — so they share this component
// and differ only in what is drawn at the blank.
export type ClozeNode = Extract<
  ExerciseNode,
  { type: "gap-filling" | "rewriting" | "mcq" }
>;

function isChoice(
  node: ClozeNode,
): node is Extract<ExerciseNode, { type: "mcq" }> {
  return node.type === "mcq";
}

// A guided-cloze blank carries no before/after — its position in the passage
// comes from the token alone. These keep the anchoring fallbacks (which only
// ever apply to gap-family blanks) from having to know that.
const beforeOf = (node: ClozeNode) => (isChoice(node) ? "" : node.content.before ?? "");
const afterOf = (node: ClozeNode) => (isChoice(node) ? "" : node.content.after ?? "");

type Segment = { text: string } | { gap: number };

// A printed blank run: 2+ underscores, an ellipsis run, or 3+ dots.
const BLANK_RUN = "(?:_{2,}|\\u2026+|\\.{3,})";
// A blank optionally tagged with its question number — "(46) ____", "46. ___",
// "46) ___" — capturing the number so an input can be placed by number.
const NUMBERED_BLANK = new RegExp(
  `(?:\\(\\s*(\\d+)\\s*\\)|(\\d+)\\s*[.)])?\\s*${BLANK_RUN}`,
  "g",
);
// The same blank at the start (after a `before` anchor) or end (before `after`),
// tolerating a leading "(46)" tag, for the fallback anchor path.
const BLANK_HEAD = new RegExp(
  `^\\s*(?:\\(?\\s*\\d+\\s*\\)?[.)]?\\s*)?${BLANK_RUN}\\s*`,
);
const BLANK_TAIL = new RegExp(
  `\\s*(?:\\(?\\s*\\d+\\s*\\)?[.)]?\\s*)?${BLANK_RUN}\\s*$`,
);
const MIN_ANCHOR = 3;

/**
 * Place each input at its PRINTED blank in the passage, matched by the number
 * tagged on the blank ("(46) ____" → question 46), falling back to sequential
 * order for an untagged blank. Accurate and deterministic — used whenever the
 * passage actually prints its blanks. Returns `count: 0` when it finds none, so
 * the caller can fall back to before/after anchoring.
 */
function buildByMarkers(
  passage: string,
  nodes: ClozeNode[],
  numbers: number[],
): { segments: Segment[]; unplaced: number[]; count: number } {
  const byNumber = new Map(numbers.map((n, index) => [n, index]));
  const segments: Segment[] = [];
  const placed = new Set<number>();
  const re = new RegExp(NUMBERED_BLANK.source, "g");
  let last = 0;
  let seq = 0;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(passage)) !== null) {
    if (match[0].trim().length === 0) continue;
    count += 1;
    const tagged = match[1] ?? match[2];
    let index =
      tagged !== undefined ? byNumber.get(Number(tagged)) : undefined;
    if (index === undefined || placed.has(index)) {
      while (seq < nodes.length && placed.has(seq)) seq += 1;
      index = seq < nodes.length ? seq : undefined;
    }
    if (index === undefined) continue; // more blanks than questions — leave it
    segments.push({ text: passage.slice(last, match.index) });
    segments.push({ gap: index });
    placed.add(index);
    last = match.index + match[0].length;
  }
  segments.push({ text: passage.slice(last) });
  const unplaced = nodes
    .map((_, index) => index)
    .filter((index) => !placed.has(index));
  return { segments, unplaced, count };
}

/**
 * Locate an anchor fragment in `lower` at/after `cursor`, trying the full text
 * then ever-shorter slices taken from the end of `edge` (the words nearest the
 * blank). Returns the match's [start, end); null if nothing specific enough hits.
 */
function locate(
  lower: string,
  cursor: number,
  fromEnd: boolean,
  edge: string,
): { at: number; end: number } | null {
  const words = edge.split(/\s+/).filter(Boolean);
  for (let k = words.length; k >= 1; k -= 1) {
    // `before` keeps its tail (nearest the blank); `after` keeps its head.
    const fragment = (fromEnd ? words.slice(words.length - k) : words.slice(0, k)).join(" ");
    if (fragment.length < MIN_ANCHOR) continue;
    const at = lower.indexOf(fragment.toLowerCase(), cursor);
    if (at !== -1) return { at, end: at + fragment.length };
  }
  return null;
}

// Passages that don't print their blanks: place inputs by matching each
// question's before/after against the text (best-effort, progressively shorter).
function buildByAnchors(
  passage: string,
  nodes: ClozeNode[],
): { segments: Segment[]; unplaced: number[] } {
  const lower = passage.toLowerCase();
  const segments: Segment[] = [];
  const placed = new Set<number>();
  let cursor = 0;

  nodes.forEach((node, index) => {
    const before = beforeOf(node).trim();
    const after = afterOf(node).trim();

    // 1) Anchor on `before`: input lands right after the matched tail.
    const b = before ? locate(lower, cursor, true, before) : null;
    if (b) {
      segments.push({ text: passage.slice(cursor, b.end) });
      segments.push({ gap: index });
      placed.add(index);
      const marker = BLANK_HEAD.exec(passage.slice(b.end));
      cursor = b.end + (marker ? marker[0].length : 0);
      return;
    }

    // 2) Else anchor on `after`: input lands right before the matched head,
    //    with any printed blank just before it absorbed so it isn't left over.
    const a = after ? locate(lower, cursor, false, after) : null;
    if (a) {
      const head = passage.slice(cursor, a.at);
      const trailing = BLANK_TAIL.exec(head);
      const textEnd = trailing ? a.at - trailing[0].length : a.at;
      segments.push({ text: passage.slice(cursor, textEnd) });
      segments.push({ gap: index });
      placed.add(index);
      cursor = a.at; // `after` renders as the next literal
      return;
    }

    // 3) Neither matched — leave it for the dedicated fallback section.
  });

  segments.push({ text: passage.slice(cursor) });
  const unplaced = nodes
    .map((_, index) => index)
    .filter((index) => !placed.has(index));
  return { segments, unplaced };
}

// The deterministic contract: the API emits one canonical gap token per blank
// (see extraction), in question order. Split on it and fill in order — no
// heuristics. The pattern is shared with `lib/gap-token.ts` rather than written
// twice, so the two cannot drift apart.

function buildByTokens(
  passage: string,
  nodes: ClozeNode[],
): { segments: Segment[]; unplaced: number[]; count: number } {
  const segments: Segment[] = [];
  const placed = new Set<number>();
  const re = new RegExp(GAP_TOKEN_SOURCE, "gi");
  let last = 0;
  let seq = 0;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(passage)) !== null) {
    count += 1;
    if (seq >= nodes.length) continue; // more tokens than questions
    segments.push({ text: passage.slice(last, match.index) });
    segments.push({ gap: seq });
    placed.add(seq);
    last = match.index + match[0].length;
    seq += 1;
  }
  segments.push({ text: passage.slice(last) });
  const unplaced = nodes
    .map((_, index) => index)
    .filter((index) => !placed.has(index));
  return { segments, unplaced, count };
}

// Place inputs into the passage, best deterministic path first:
//   1. `{gap}` tokens (the API's canonical contract),
//   2. printed blanks tagged with their number, or bare underscores (legacy /
//      already-extracted data),
//   3. before/after anchoring when the passage prints no blanks at all.
function buildCloze(
  passage: string,
  nodes: ClozeNode[],
  numbers: number[],
): { segments: Segment[]; unplaced: number[] } {
  const byTokens = buildByTokens(passage, nodes);
  if (byTokens.count > 0) return byTokens;
  const byMarkers = buildByMarkers(passage, nodes, numbers);
  if (byMarkers.count > 0) return byMarkers;
  return buildByAnchors(passage, nodes);
}

export function ClozeSection({
  passage,
  nodes,
  numbers,
  answers,
  onChange,
  mode = "practice",
  rootBank = null,
  editKey,
  editLevel = "section",
  title = null,
}: {
  /** The passage's title, in the card's top bar like every passage's. */
  title?: string | null;
  /** Whether `editKey` is a section's or a part that holds the cloze itself. */
  editLevel?: "part" | "section";
  /**
   * The section's key in edit mode: its blanks then drag between words (or
   * move with the arrow keys), and a blank then a word makes that word its
   * answer. The edit goes to the editor's `onBlanksMove`.
   */
  editKey?: string;
  /** The section's cloze passage (paragraphs). Empty → reconstruct from before/after. */
  passage: string[] | null;
  nodes: ClozeNode[];
  /** 1-based question number per node, shown on its blank. */
  numbers: number[];
  answers: Record<string, ExerciseAnswer>;
  onChange: (nodeId: string, value: ExerciseAnswer) => void;
  mode?: "practice" | "result";
  /** A banked word-formation's bank: each blank picks its root before the word. */
  rootBank?: string[] | null;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const [dragging, setDragging] = useState<number | null>(null);
  // A blank picked to take another word: the next word clicked becomes its answer.
  const [armed, setArmed] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // The passage's text is typed into only after "Edit passage".
  const [textEditing, setTextEditing] = useState(false);
  // The blank whose settings are open, anchored to its number.
  const fullText = (passage ?? []).join("\n\n").trim();
  const tokenCount = countGapTokens(fullText);
  // A passage with no blanks yet is editable too when nothing else places its
  // questions: no printed blanks and no before/after to anchor on.
  const blankSlate =
    tokenCount === 0 &&
    fullText.length > 0 &&
    !new RegExp(BLANK_RUN).test(fullText) &&
    nodes.every((node) => !beforeOf(node).trim() && !afterOf(node).trim());
  const editing = Boolean(editor && editKey && (tokenCount > 0 || blankSlate));
  const pieces = editing ? gapPieces(fullText) : [];
  const words = pieces.map((piece, at) => (piece.kind === "word" ? at : -1)).filter((at) => at >= 0);
  // Tokens fill questions in order, so the questions past the last token have
  // no blank in the text yet: they wait above the passage to be placed.
  const unplacedInText = editing
    ? nodes
        .map((_, index) => index)
        .filter((index) => index >= tokenCount && !editor?.questionMeta?.(nodes[index]).discarded)
    : [];
  // Every question goes in the order, the unplaced ones last, so a host that
  // sorts by it keeps them after the placed ones instead of shuffling them in.
  const ids = (order: number[]) =>
    [...order, ...unplacedInText.filter((index) => !order.includes(index))]
      .map((old) => nodes[old]?.id)
      .filter((id): id is string => Boolean(id));
  const move = (gap: number, beforeWord: number) => {
    const result = moveGap(fullText, gap, beforeWord);
    if (!result || !editor || !editKey) return;
    editor.onBlanksMove(editKey, splitPassage(result.text) ?? [result.text], ids(result.order));
  };
  // Give an unplaced question its blank at a word: the word becomes its
  // answer, or for an options blank the blank goes in front of the word.
  const place = (index: number, wordPiece: number) => {
    const node = nodes[index];
    if (!node || !editor || !editKey) return;
    const result = gapIntoWord(fullText, wordPiece, index, isChoice(node));
    if (!result) return;
    editor.onBlanksMove(editKey, splitPassage(result.text) ?? [result.text], ids(result.order));
    if (!isChoice(node)) {
      const accepted = node.content.accepted_answers ?? [];
      editor.onNodeChange(node.id, {
        ...node,
        content: { ...node.content, accepted_answers: [result.word, ...accepted.filter((answer) => answer && answer !== result.word)] },
      } as ExerciseNode);
    }
    setArmed(null);
  };
  const take = (gap: number, wordPiece: number) => {
    if (gap >= tokenCount) return place(gap, wordPiece);
    const node = nodes[gap];
    if (!node || !editor || !editKey || isChoice(node)) return;
    const accepted = node.content.accepted_answers ?? [];
    const result = gapOntoWord(fullText, gap, wordPiece, accepted[0] ?? "");
    if (!result) return;
    editor.onBlanksMove(editKey, splitPassage(result.text) ?? [result.text], ids(result.order));
    editor.onNodeChange(node.id, {
      ...node,
      content: { ...node.content, accepted_answers: [result.word, ...accepted.slice(1)] },
    } as ExerciseNode);
    setArmed(null);
  };
  // One word left or right of where the blank sits.
  const nudge = (pieceAt: number, gap: number, direction: -1 | 1) => {
    const nextWordAfter = words.find((at) => at > pieceAt);
    const position = nextWordAfter === undefined ? words.length : words.indexOf(nextWordAfter);
    const target = words[position + direction];
    if (target !== undefined) move(gap, target);
  };
  /**
   * A blank's number: its marker, which in edit mode also drags the blank to
   * another word (or nudges it with the arrow keys) and opens its settings.
   */
  const badge = (index: number, pieceAt?: number) =>
    nodes[index] ? (
      <QuestionMarker
        node={nodes[index]}
        number={numbers[index] ?? index + 1}
        className="mr-1"
        active={armed === index}
        move={
          editing && pieceAt !== undefined
            ? {
                onDragStart: (event) => {
                  event.dataTransfer.setData("text/plain", String(index));
                  event.dataTransfer.effectAllowed = "move";
                  setDragging(index);
                },
                onDragEnd: () => {
                  setDragging(null);
                  setOver(null);
                },
                onClick: () => setArmed(null),
                onKeyDown: (event) => {
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    nudge(pieceAt, index, event.key === "ArrowLeft" ? -1 : 1);
                  }
                },
              }
            : undefined
        }
        extra={
          isChoice(nodes[index])
            ? null
            : (close: () => void) => (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    close();
                    setArmed(index);
                  }}
                >
                  {t("exercise.edit.pickWord.action", "Make Another Word This Blank")}
                </Button>
              )
        }
      />
    ) : null;
  const blank = (index: number, pieceAt?: number) => {
    const node = nodes[index];
    const raw = answers[node.id];
    const { root, word: value } = rootedAnswer(raw);

    // A guided cloze prints its options under the blank, so the blank is a
    // select. Each one carries its OWN options (unlike gapped-text, where the
    // whole section shares a pool), so they come off the node.
    if (isChoice(node)) {
      const options = node.content.options ?? [];
      const chosen = node.content.correct_option_id;
      const isCorrect = mode === "result" && value === chosen;
      return (
        <span className="mx-0.5 inline-flex items-center align-middle">
          {badge(index, pieceAt)}
          <Select
            value={value}
            disabled={mode === "result"}
            onValueChange={(next) => onChange(node.id, next === NO_OPTION ? "" : next)}
          >
            <SelectTrigger
              size="sm"
              aria-label={t("exercise.renderer.blankN", "Blank {n}", { n: numbers[index] ?? index + 1 })}
              className={cn(
                "inline-flex h-8 max-w-[16rem] shrink-0 gap-1 rounded-sm border-2 bg-card px-2 py-0.5 text-[inherit] font-bold shadow-none",
                mode === "result" &&
                  (isCorrect
                    ? "border-success bg-success-bg text-mint-700"
                    : "border-error bg-error-bg text-error"),
              )}
            >
              <SelectValue placeholder={t("exercise.renderer.chooseOption", "— choose —")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_OPTION}>{t("exercise.renderer.chooseOption", "— choose —")}</SelectItem>
              {options.map((option, i) => (
                <SelectItem key={option.id} value={option.id}>
                  {optionLetters(options)[i]}. {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </span>
      );
    }

    const correct = node.content.accepted_answers?.[0];
    const isCorrect =
      mode === "result" &&
      correct !== undefined &&
      value.trim().toLowerCase() === correct.toLowerCase();
    const keyedRoot = node.content.root;
    // With a bank the answer is `{ root, word }`; without, the word alone.
    const emit = (nextRoot: string, nextWord: string) =>
      onChange(node.id, rootBank ? rootedValue(nextRoot, nextWord) : nextWord);
    return (
      <span className="mx-0.5 inline-flex items-center align-middle">
        {badge(index, pieceAt)}
        {rootBank ? (
          <RootPick
            bank={rootBank}
            value={root}
            disabled={mode === "result"}
            verdict={
              mode === "result" && keyedRoot !== undefined
                ? root.toLowerCase() === keyedRoot.toLowerCase()
                : undefined
            }
            onChange={(next) => emit(next, value)}
          />
        ) : null}
        <AnswerStack node={node} float>
        <Input
          {...EXAM_FIELD_PROPS}
          value={value}
          // The number badge already labels the blank, so a student's input
          // stays clean; in the editor it says the box takes the answer key.
          placeholder={editor ? t("exercise.edit.answerShort", "Answer") : undefined}
          disabled={mode === "result"}
          onChange={(event) => emit(root, event.target.value)}
          size={Math.max(value.length, 6)}
          className={cn(
            "field-sizing-content inline-flex h-8 w-auto min-w-[90px] max-w-full shrink-0 rounded-sm border-2 bg-card px-2 py-0.5 text-center text-[inherit] font-bold",
            mode === "result" &&
              (isCorrect
                ? "border-success bg-success-bg text-mint-700"
                : "border-error bg-error-bg text-error"),
          )}
        />
        </AnswerStack>
        {/* A paragraph-shape word formation prints its words down the margin,
            one per blank — so the word belongs HERE, beside its own input, not
            in a bank under the passage. `InlineBlank` draws the same chip for
            the sentence-shape run; both read off `content.given_word`, because
            which shape the paper used is presentation and not the task. */}
        {/* Not beside a root picker: there the given word IS the root. */}
        {!isChoice(node) && node.content.given_word && !rootBank ? <span className="ml-1 inline-flex items-center rounded-sm border-2 border-lav-300 bg-lav-bg px-1.5 py-0 align-middle text-[10px] font-extrabold text-lav-700">{node.content.given_word}</span> : null}
      </span>
    );
  };

  const text = (passage ?? []).join("\n\n").trim();

  // The passage is a card with the same top bar as every passage, which holds
  // its title and, in the editor, Edit passage. Not `overflow-hidden`: a
  // blank's settings menu hangs out of it.
  const card = "rounded-2xl border bg-card shadow-sm";
  const wrapper = cn("p-5 sm:p-7", PASSAGE_TEXT_INLINE);
  const owner = editKey ? { level: editLevel, key: editKey } : undefined;

  // No passage: reconstruct the sentence from each gap's before/after.
  if (!text) {
    return (
      <div className={card}>
        {title?.trim() || owner ? <PassageCardHeader title={title} owner={owner} /> : null}
      <div className={wrapper}>
        {nodes.map((node, index) => (
          <span key={node.id}>
            {/* A run of separate sentences can print one to transform above an
                item, as `InlineBlank` does; a passage has nowhere to put it. */}
            {!isChoice(node) && node.content.source_sentence ? (
              <span className="block text-sm leading-6 text-muted-foreground">
                {node.content.source_sentence}
              </span>
            ) : null}
            {beforeOf(node) ? <>{beforeOf(node)} </> : null}
            {blank(index)}
            {afterOf(node) ? <> {afterOf(node)}</> : null}{" "}
          </span>
        ))}
      </div>
      </div>
    );
  }

  if (editing) {
    // Read-only by default: blanks drag between words, and a blank's number
    // opens its settings. "Edit passage" shows the raw text with its `{gap}`
    // tokens, typed into in place; "Done" goes back.
    const canonical = piecesText(pieces);
    const missing = (key: number) => (
      // A token with no question to fill it (more blanks than questions).
      <span key={key} className="rounded-sm border-2 border-dashed border-error px-2 text-xs font-bold text-error">{"{gap}"}</span>
    );
    return (
      <div className="space-y-2">
        {/* Only what the teacher is in the middle of: no standing hint. */}
        {textEditing || armed !== null ? (
          <p className={SECTION_MARKER}>
            {textEditing
              ? t("exercise.edit.typePassage", "Type in the passage to change it; each {gap} is a question's place. Enter starts a new paragraph.")
              : armed !== null && armed >= tokenCount
                ? nodes[armed] && isChoice(nodes[armed])
                  ? t("exercise.edit.placeBefore", "Click the word that question {n}'s blank should go before.", { n: numbers[armed] ?? armed + 1 })
                  : t("exercise.edit.placeWord", "Click the word that question {n} should replace. That word becomes its answer.", { n: numbers[armed] ?? armed + 1 })
                : t("exercise.edit.pickWord", "Click the word that blank {n} should be. Its old answer goes back into the text.", { n: numbers[armed ?? 0] ?? (armed ?? 0) + 1 })}
          </p>
        ) : null}
        {unplacedInText.length ? (
          // Questions with no blank in the text yet, such as one just added:
          // pinned to the top of the scroll so it stays in view while the
          // word is found further down.
          <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-xl border-2 border-dashed border-rose-300 bg-rose-50 px-3 py-2 shadow-md">
            <p className="text-[11px] font-extrabold text-rose-700">
              {unplacedInText.every((index) => isChoice(nodes[index]))
                ? t("exercise.edit.notInTextChoice", "Not in the passage yet: click a question, then the word its blank goes before.")
                : t("exercise.edit.notInText", "Not in the passage yet: click a question, then the word it should replace.")}
            </p>
            {unplacedInText.map((index) => (
              <span key={nodes[index].id} className="inline-flex items-center gap-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={armed === index ? "default" : "outline"}
                  aria-pressed={armed === index}
                  aria-label={t("exercise.edit.placeQuestion", "Place question {n} in the passage", { n: numbers[index] ?? index + 1 })}
                  onClick={() => {
                    setTextEditing(false);
                    setArmed((current) => (current === index ? null : index));
                  }}
                >
                  {numbers[index] ?? index + 1}
                </Button>
                {editor?.onRemoveQuestion ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 text-muted-foreground hover:text-error"
                    aria-label={t("exercise.edit.removeQuestion", "Remove question {n}", { n: numbers[index] ?? index + 1 })}
                    onClick={() => {
                      if (armed === index) setArmed(null);
                      editor.onRemoveQuestion?.(nodes[index].id);
                    }}
                  >
                    <X className="size-4" />
                  </Button>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
        <div className={card}>
          <PassageCardHeader title={title} owner={owner}>
            {armed !== null ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setArmed(null)}>
                {t("exercise.edit.cancel", "Cancel")}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant={textEditing ? "default" : "outline"} onClick={() => setTextEditing((value) => !value)}>
              {textEditing ? t("exercise.edit.done", "Done") : t("exercise.edit.editPassage", "Edit Passage")}
            </Button>
          </PassageCardHeader>
        <div className={cn(wrapper, "whitespace-pre-wrap")}>
          {textEditing
            ? (
                // The raw passage, each question's place a `{gap}` token: typed
                // around, moved or deleted like any other text.
                <EditableText
                  value={canonical}
                  multiline
                  label={t("exercise.edit.passageText", "Passage text")}
                  onChange={(value) => editor && editKey && editor.onPassageChange(editKey, splitPassage(value) ?? [value])}
                />
              )
            : pieces.map((piece, at) => {
                if (piece.kind === "space") return <span key={at}>{piece.text}</span>;
                if (piece.kind === "gap") {
                  const node = nodes[piece.index];
                  if (!node) return missing(at);
                  // A discarded or removed question's gap goes with it.
                  if (editor?.questionMeta?.(node).discarded) return null;
                  return <span key={at}>{blank(piece.index, at)}</span>;
                }
                return (
                  <span
                    key={at}
                    onDragOver={(event) => {
                      if (dragging === null) return;
                      event.preventDefault();
                      setOver(at);
                    }}
                    onDragLeave={() => setOver((current) => (current === at ? null : current))}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragging !== null) move(dragging, at);
                      setDragging(null);
                      setOver(null);
                    }}
                    onClick={() => (armed !== null ? take(armed, at) : undefined)}
                    className={cn(
                      "rounded-sm",
                      over === at && "bg-rose-50 shadow-[inset_3px_0_0_var(--color-rose-500)]",
                      armed !== null && "cursor-pointer hover:bg-rose-100",
                    )}
                  >
                    {piece.text}
                  </span>
                );
              })}
        </div>
        </div>
      </div>
    );
  }

  const { segments, unplaced } = buildCloze(text, nodes, numbers);
  // A passage whose blanks are printed ("(36) ____") or found from each
  // question's before/after has no tokens to drag, but its text is still the
  // section's and is typed into as written.
  const rawEditable = Boolean(editor && editKey);

  return (
    <div className="space-y-4">
      {textEditing && rawEditable ? (
        <p className={SECTION_MARKER}>
          {t("exercise.edit.typePrintedPassage", "Type in the passage to change it. Keep each numbered blank, such as (36) ____, where its question goes.")}
        </p>
      ) : null}
      <div className={card}>
        <PassageCardHeader title={title} owner={owner}>
          {rawEditable ? (
            <Button type="button" size="sm" variant={textEditing ? "default" : "outline"} onClick={() => setTextEditing((value) => !value)}>
              {textEditing ? t("exercise.edit.done", "Done") : t("exercise.edit.editPassage", "Edit Passage")}
            </Button>
          ) : null}
        </PassageCardHeader>
        <div className={cn(wrapper, "whitespace-pre-wrap")}>
          {textEditing && rawEditable ? (
            <EditableText
              value={text}
              multiline
              label={t("exercise.edit.passageText", "Passage text")}
              onChange={(value) => editor && editKey && editor.onPassageChange(editKey, splitPassage(value) ?? [value])}
            />
          ) : (
            segments.map((segment, k) =>
              "text" in segment ? (
                <span key={k}>{segment.text}</span>
              ) : (
                <span key={k}>{blank(segment.gap)}</span>
              ),
            )
          )}
        </div>
      </div>

      {/* Gaps whose anchor wasn't found in the passage still need answering. */}
      {unplaced.length ? (
        <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <p className={cn("mb-3", SECTION_MARKER)}>
            {t("exercise.renderer.alsoComplete", "Also complete")}
          </p>
          <div className={cn("space-y-3", PASSAGE_TEXT_INLINE)}>
            {unplaced.map((index) => (
              <div key={nodes[index].id}>
                {beforeOf(nodes[index]) ? <>{beforeOf(nodes[index])} </> : null}
                {blank(index)}
                {afterOf(nodes[index]) ? <> {afterOf(nodes[index])}</> : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
