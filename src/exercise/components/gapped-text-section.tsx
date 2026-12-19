import { PASSAGE_TEXT_INLINE } from "../lib/type-scale";
import { cn } from "../../lib/utils";
import type { ReactNode } from "react";
import {
  ParagraphDrop,
  SlotContent,
  type DropItem,
} from "./paragraph-drop";
import { useI18n } from "../../context/I18nContext";
import { joinGapMarkerSplit, splitPassageOnGapMarkers } from "../lib/gap-token";
import type { ExerciseAnswer, ExerciseNode } from "../lib/exercises";
import { optionLetters } from "../lib/option-letters";
import { EditableText, QuestionMarker, QuestionSettingsButton } from "./exercise-edit";
import { PassageCardHeader, type PassageOwner } from "./passage-card-header";

// A gapped-text section: a passage with whole paragraphs removed, refilled from
// a lettered pool by DRAGGING each paragraph into its gap.
//
// The task on paper is spatial — you put the paragraph in the hole — so the
// passage is the interface: gaps sit inline where they belong, and the pool
// depletes as they fill. A table of dropdowns beside the passage would make the
// student hold "gap 3 is the one after the bit about funding" in their head.
//
// Each gap is one `mcq` question whose options are the shared pool (identical
// on every question) and whose answer is the chosen paragraph's option id. The
// drag
// machinery is shared with jumbled paragraphs — see `paragraph-drop.tsx`.
export type GappedChoiceNode = Extract<ExerciseNode, { type: "mcq" }>;

export function GappedTextSection({
  passage,
  nodes,
  numbers,
  answers,
  onChange,
  mode = "practice",
  onTextChange,
  title,
  owner,
  headerAction,
}: {
  /** The passage's title, in the card's header like every shared passage's. */
  title?: string | null;
  /** The section the passage belongs to, for the editor's label and title edits. */
  owner?: PassageOwner;
  /** Controls for the card's header, such as the editor's "Edit passage". */
  headerAction?: ReactNode;
  /**
   * Edit mode: the text between the gaps is typed in place, and the whole
   * passage, its gap markers kept, comes back here.
   */
  onTextChange?: (text: string) => void;
  /** The passage with its gap markers. */
  passage: string[] | null;
  nodes: GappedChoiceNode[];
  /** 1-based question number per node. */
  numbers: number[];
  answers: Record<string, ExerciseAnswer>;
  onChange: (nodeId: string, value: ExerciseAnswer) => void;
  mode?: "practice" | "result";
}) {
  const { t } = useI18n();
  // The pool is shared; take it from the first gap. Letters are the paper's own
  // where the ids carry them — see `optionLetters`.
  const options = nodes[0]?.content.options ?? [];
  const letters = optionLetters(options);
  const items: DropItem[] = options.map((option, index) => ({
    id: option.id,
    letter: letters[index],
    label: option.label,
  }));
  const itemById = new Map(items.map((item) => [item.id, item]));

  const assignment: Record<string, string | undefined> = {};
  for (const node of nodes) {
    const raw = answers[node.id];
    if (typeof raw === "string" && raw) assignment[node.id] = raw;
  }

  const assign = (slotId: string, itemId: string | null, previousSlotId?: string) => {
    // Moving a paragraph must EMPTY the gap it came from, or the pool stops
    // depleting and the same paragraph fills two gaps.
    if (previousSlotId && previousSlotId !== slotId) onChange(previousSlotId, null);
    onChange(slotId, itemId);
  };

  const text = (passage ?? []).join("\n\n");
  // A gapped text is marked with whatever the PAPER printed — a bare number on
  // its own line, "[37]", a ruled line — not the `{gap}` token a cloze carries,
  // because the section prompt asks for the passage "with its numbered gaps
  // marked" verbatim. Splitting on the token alone would match nothing, so every
  // passage would take the fallback below with the gaps piled up under the text.
  // `splitPassageOnGaps` tries each marker style and accepts only the one that
  // accounts for exactly this section's gaps. When none does — an import with no
  // markers at all — the fallback still stands: the passage, then a numbered
  // slot per gap. Draggable either way, just without the text woven around them.
  const split = text ? splitPassageOnGapMarkers(text, nodes.length) : null;
  const chunks = split?.chunks ?? null;
  const chunkLabel = t("exercise.edit.passageText", "Passage text");
  /** One chunk as printed, or typed into in edit mode. */
  const chunkText = (index: number, chunk: string) =>
    onTextChange && split ? (
      <EditableText
        value={chunk}
        multiline
        label={chunkLabel}
        onChange={(value) =>
          onTextChange(joinGapMarkerSplit({ ...split, chunks: split.chunks.map((c, at) => (at === index ? value : c)) }))
        }
      />
    ) : (
      chunk
    );

  // `placeholder` doubles as the select's empty option in select mode, so the
  // instruction has to match the control the student is actually looking at.
  // A filled gap shows its paragraph in full, as its own block in the passage,
  // except where the gap is a select: that stays inline and the full text is in
  // the list under the passage.
  const isFull = (index: number, withSelect: boolean) =>
    Boolean(assignment[nodes[index].id] && itemById.has(assignment[nodes[index].id] ?? "")) && !withSelect;
  const gapSlot = (index: number, placeholder: string, withSelect: boolean) => {
    const item = itemById.get(assignment[nodes[index].id] ?? "");
    const inFull = isFull(index, withSelect);
    return (
      <span
        className={cn(
          "gap-1.5",
          inFull ? "my-2 flex items-start" : "mx-1 inline-flex items-center align-middle",
        )}
      >
        <QuestionMarker node={nodes[index]} number={numbers[index]} className={inFull ? "mt-2.5" : undefined} />
        <SlotContent
          item={item}
          placeholder={placeholder}
          disabled={mode !== "practice"}
          onClear={() => onChange(nodes[index].id, null)}
          showText={inFull}
        />
        {/* The gap's question settings, after its slot. */}
        <QuestionSettingsButton node={nodes[index]} number={numbers[index]} />
      </span>
    );
  };

  return (
    <ParagraphDrop
      items={items}
      slots={nodes.map((node) => node.id)}
      slotNames={numbers.map((number) => t("exercise.renderer.gapName", "gap {n}", { n: number }))}
      assignment={assignment}
      onAssign={assign}
      disabled={mode !== "practice"}
      poolLabel={t("exercise.renderer.poolDragGap", "Paragraphs · drag each one into its gap, or tap it then its gap")}
      selectPoolLabel={t("exercise.renderer.poolChooseGap", "Paragraphs · choose one at each gap")}
      renderSlots={(slot, dropMode) => {
        // Only where a select is genuinely rendered — a read-only review keeps
        // the old wording, and shows each placed paragraph in full.
        const withSelect = dropMode === "select" && mode === "practice";
        const placeholder =
          withSelect
            ? t("exercise.renderer.choosePlaceholder", "choose…")
            : t("exercise.renderer.dropParagraph", "drop a paragraph");
        return (
          // The same titled card as a side-by-side reading passage: this text is
          // the section's shared passage, only with its gaps in it.
          // Not `overflow-hidden`: a gap's settings menu hangs below its marker.
          <div className="rounded-2xl border bg-card shadow-sm">
            <PassageCardHeader title={title} owner={owner}>{headerAction}</PassageCardHeader>
            <div className={cn("p-5 sm:p-6", PASSAGE_TEXT_INLINE)}>
            {chunks ? (
              chunks.map((chunk, index) => (
                <span key={index}>
                  <span className="whitespace-pre-wrap">
                    {/* A paragraph in full is a block, which ends its line
                        itself: the newline after its marker would add an
                        empty line below it. */}
                    {chunkText(
                      index,
                      !onTextChange && index > 0 && isFull(index - 1, withSelect) ? chunk.replace(/^\r?\n/, "") : chunk,
                    )}
                  </span>
                  {index < nodes.length
                    ? slot(nodes[index].id, gapSlot(index, placeholder, withSelect), isFull(index, withSelect))
                    : null}
                </span>
              ))
            ) : (
              <div className="space-y-3">
                {onTextChange ? (
                  <p className="whitespace-pre-wrap">
                    <EditableText value={text} multiline label={chunkLabel} onChange={onTextChange} />
                  </p>
                ) : text ? (
                  <p className="whitespace-pre-wrap">{text}</p>
                ) : null}
                {nodes.map((node, index) => (
                  <div key={node.id}>{slot(node.id, gapSlot(index, placeholder, withSelect), isFull(index, withSelect))}</div>
                ))}
              </div>
            )}
            </div>
          </div>
        );
      }}
    />
  );
}
