import { PASSAGE_TEXT, PASSAGE_TITLE, SECTION_MARKER } from "../lib/type-scale";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BookOpen, ChevronDown, Eye, EyeOff, Plus } from "lucide-react";

import { Button } from "../../components/ui/button";
import { useI18n } from "../../context/I18nContext";
import { cn } from "../../lib/utils";
import type { Translate } from "../i18n";
import { useExerciseTourAnchor } from "../lib/tour-anchors";
import { useScrollPane } from "../lib/use-scroll-pane";
import type { CollectionStub } from "../types";
import { useShellGutter, useShellWiden } from "../live/student-shell";
import { AnnotatablePassage } from "./annotatable-passage";
import { EditableText, useExerciseEditor } from "./exercise-edit";
import { PassageCardHeader } from "./passage-card-header";
import { PassageText } from "./passage-text";
import { showsWordBank } from "../lib/collection-info";
import { SectionWordBankField } from "../import/section-info-fields";

/** The heading lines of a part or section, as `collectionHeading` reads them. */
export interface CollectionHeading {
  /** The part's title, or "Part" when it has none; null outside a part. */
  part: string | null;
  /** The part's own instruction, when it has one. */
  partInstruction: string | null;
  /** The section's instruction, else its title; null when neither (or no section). */
  section: string | null;
}

// The part/section heading lines for a stub, for surfaces that show the heading
// somewhere other than inside the question flow (the runner puts it in the top
// bar). `part` is the paper-level label, `section` the run's instruction.
export function collectionHeading(stub: CollectionStub | null | undefined, t: Translate): CollectionHeading {
  const part = stub?.kind === "part" ? stub : stub?.parent ?? null;
  const section = stub?.kind === "section" ? stub : null;
  return {
    part: part ? part.title || t("exercise.renderer.part", "Part") : null,
    partInstruction: part?.instruction?.trim() || null,
    section: section?.instruction?.trim() || section?.title?.trim() || null,
  };
}

// The part/section context a question sits in: "Part 2" + its instruction, the
// section's header line, and the shared passage the question is judged against.
// Wraps the question wherever one is shown (runner, preview, review) using the
// collection stub the API embeds per exercise — the stub is student-safe by
// construction, so this is the same component for both roles.
//
// It takes the question as `children` rather than rendering above it because the
// passage and the question are read *together*: stacked, a reading passage
// pushes the question it asks about off-screen, so answering means scrolling up
// and down for every one of a section's questions. Side by side, both stay in
// view and only the passage column scrolls.
//
// `hideHeader` suppresses the part/section header bar — the runner lifts that
// into the top bar, so rendering it here too would duplicate it.
export function CollectionContext({
  stub,
  children,
  hideHeader,
  hidePassage,
  preferPartPassage,
  enableAnnotations,
}: {
  stub: CollectionStub | null | undefined;
  children?: ReactNode;
  hideHeader?: boolean;
  // Suppress the passage panel entirely.
  hidePassage?: boolean;
  // Show ONLY the part's (reading) passage beside the question, ignoring the
  // section's own text. A summary-completion section has both: the part's
  // reading passage (side-by-side reference) AND the section's summary (which is
  // rendered as the cloze itself), so the cloze passes this to keep the reading
  // passage on the left while it owns the summary.
  preferPartPassage?: boolean;
  // Let the student highlight and take notes on the side-by-side passage.
  enableAnnotations?: boolean;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const passageAnchor = useExerciseTourAnchor("passage");
  const [showPassage, setShowPassage] = useState(true);
  const [showHeading, setShowHeading] = useState(true);
  // In the editor the passage reads as the student sees it until "Edit passage".
  const [passageEditing, setPassageEditing] = useState(false);
  // The questions column is its own scroll pane in the side-by-side layout, so
  // it publishes its height for the drag pool that pins inside it.
  const questionsRef = useScrollPane<HTMLDivElement>();

  // A section's part carries the paper-level header; the passage may sit on
  // either level (a paper can pin one passage over several sections).
  const part = stub?.kind === "part" ? stub : stub?.parent;
  const section = stub?.kind === "section" ? stub : null;
  // A passage the teacher just chose to add: shown empty, ready to type, until
  // the first words reach the host (a host may drop an empty passage).
  const [adding, setAdding] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const filled = (holder: CollectionStub | null | undefined) => Boolean(holder?.passage?.some((p) => p.trim()));
  const pending = (holder: CollectionStub | null | undefined): CollectionStub | null =>
    holder && editor && adding === holder.appsheet_key ? { ...holder, passage: [""] } : null;
  const shown = (holder: CollectionStub | null | undefined): CollectionStub | null =>
    holder?.passage?.length ? holder : pending(holder);
  // A page whose section and part both carry a passage shows one at a time,
  // with a switch in the card's top bar; the section's first.
  const [showPart, setShowPart] = useState(false);
  const bothPassages = !hidePassage && !preferPartPassage && filled(section) && filled(part);
  const passageHolder = hidePassage
    ? null
    : preferPartPassage || (bothPassages && showPart)
      ? shown(part)
      : (section?.passage?.length ? section : null) ?? pending(section) ?? shown(part);
  const passageLevel = passageHolder && passageHolder.appsheet_key === part?.appsheet_key ? "part" : "section";
  // A passage just added isn't on the host's stubs yet, so the shell doesn't
  // know to go side by side: ask it to while that empty card shows.
  const widen = useShellWiden();
  const pendingShown = Boolean(passageHolder && passageHolder !== section && passageHolder !== part);
  useEffect(() => {
    if (!pendingShown || !widen) return;
    widen(true);
    return () => widen(false);
  }, [pendingShown, widen]);

  const hasHeader =
    !hideHeader && Boolean(part?.title || part?.instruction || section?.instruction);

  // The editor offers a passage where the page has room to show one and its
  // part or section has none yet. A section's own text (a cloze, gapped text)
  // is that layout's to draw, so only the part's is offered there.
  const addSection = Boolean(editor && section && !hidePassage && !preferPartPassage && !filled(section) && !passageHolder);
  // A part's passage shows only where no section passage takes its place.
  const addPart = Boolean(editor && part && !hidePassage && !filled(part) && !passageHolder);
  const add = (key: string) => {
    setPassageEditing(true);
    setAdding(key);
    setChoosing(false);
  };
  const options = [
    addSection && section ? { key: section.appsheet_key, label: t("exercise.edit.chooseSectionPassage", "Section Passage") } : null,
    addPart && part ? { key: part.appsheet_key, label: t("exercise.edit.choosePartPassage", "Part Passage") } : null,
  ].filter((option): option is { key: string; label: string } => option !== null);
  // Left of a single-column page, a dashed box like "New question", so the
  // questions don't move; without that room, one small button above them.
  // With both levels open, a press asks which.
  const gutter = useShellGutter();
  const addLabel =
    options.length > 1
      ? t("exercise.edit.addPassage", "Add Passage")
      : options[0]?.key === part?.appsheet_key
        ? t("exercise.edit.addPartPassage", "Add Part Passage")
        : t("exercise.edit.addSectionPassage", "Add Section Passage");
  const choices =
    choosing && options.length > 1 ? (
      <>
        {options.map((option) => (
          <Button key={option.key} type="button" size="sm" variant="outline" onClick={() => add(option.key)}>
            {option.label}
          </Button>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={() => setChoosing(false)}>
          {t("exercise.edit.cancel", "Cancel")}
        </Button>
      </>
    ) : null;
  const press = () => (options.length > 1 ? setChoosing(true) : options[0] && add(options[0].key));
  const adders = !options.length ? null : gutter ? (
    createPortal(
      // The height of the pane beside the questions, where the passage would sit.
      <div className="pointer-events-auto flex h-full w-full max-w-md flex-col gap-2">
        {choices ?? (
          <button
            type="button"
            onClick={press}
            className="flex min-h-16 w-full flex-1 items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border px-4 text-sm font-semibold text-muted-foreground transition-colors hover:border-rose-300 hover:text-foreground"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-ink-700">
              <Plus className="size-4" />
            </span>
            {addLabel}
          </button>
        )}
      </div>,
      gutter,
    )
  ) : (
    <div className="mb-3 flex shrink-0 flex-wrap items-center justify-end gap-2">
      {choices ?? (
        <Button type="button" size="sm" variant="outline" onClick={press}>
          <Plus className="size-4" />
          {addLabel}
        </Button>
      )}
    </div>
  );

  // A word-formation section's shared word box, shown once for the whole run of
  // blank questions. Reference only — the student types the word (each blank is
  // a gap-filling question), so nothing here is interactive or depleting.
  const wordBank = section?.info?.word_bank ?? null;
  // In the editor the bank is edited where it shows, as chips with a box to add.
  const bankEditable = Boolean(editor?.onSectionInfoChange && section && showsWordBank(section.info));
  const wordBankPanel = bankEditable && section ? (
    <div className="mb-4 shrink-0">
      <SectionWordBankField
        info={section.info}
        onChange={(info) => editor?.onSectionInfoChange?.(section.appsheet_key, info)}
      />
    </div>
  ) : wordBank && wordBank.length ? (

      <div className="mb-4 shrink-0 rounded-2xl border border-dashed bg-muted/30 px-4 py-3">
        <p className={cn("mb-2", SECTION_MARKER)}>
          {t("exercise.renderer.wordBank", "Word bank")}
        </p>
        <div className="flex flex-wrap gap-2">
          {wordBank.map((word) => (
            <span
              key={word}
              className="rounded-full border-2 bg-card px-3 py-1 text-sm font-extrabold text-ink-700 shadow-sm"
            >
              {word}
            </span>
          ))}
        </div>
      </div>
    ) : null;

  // The host's end-of-list control (New question), after the questions.
  const footer = editor?.questionsFooter ? <div className="mt-4 shrink-0">{editor.questionsFooter}</div> : null;

  // No context at all — render the question exactly as if this wrapper weren't
  // here, so a standalone question is never boxed in an empty layout.
  if (!stub || (!hasHeader && !passageHolder && !wordBankPanel)) {
    return (
      <>
        {adders}
        {children}
        {footer}
      </>
    );
  }

  const header = hasHeader ? (
    // `top-0`, not an offset under the top bar: the bar is not overlapping
    // chrome the content scrolls beneath — the shell is a fixed viewport and this
    // sits inside the content pane, which starts below it (see StudentShell).
    <div className="sticky top-0 z-10 mb-4 shrink-0 rounded-2xl border bg-muted/60 backdrop-blur supports-[backdrop-filter]:bg-muted/50">
      <button
        type="button"
        onClick={() => setShowHeading((current) => !current)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
      >
        <span className="min-w-0 truncate text-[11px] font-extrabold text-rose-700">
          {part?.title || section?.instruction || part?.instruction}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            !showHeading && "-rotate-90",
          )}
        />
      </button>
      {showHeading ? (
        <div className="border-t px-4 py-3">
          {part?.instruction ? (
            <p className="text-xs font-semibold leading-5 text-muted-foreground">
              {part.instruction}
            </p>
          ) : null}
          {section?.instruction ? (
            <p
              className={cn(
                "text-xs font-bold leading-5 text-foreground",
                part?.instruction && "mt-1.5 border-t pt-1.5",
              )}
            >
              {section.instruction}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : null;

  if (!passageHolder?.passage?.length) {
    return (
      <>
        {header}
        {adders}
        {wordBankPanel}
        {children}
        {footer}
      </>
    );
  }

  // `{gap}` is the renderer's contract, not something to show a reader — this
  // is the prose path (no inputs), so each token draws as a printed blank, and
  // the teacher's markup draws as styling (PassageText).
  //
  // `whitespace-pre-wrap` because a passage paragraph is not always one run of
  // prose: a labelled section ("A\nThe first thing to note...") or a set-out
  // list carries its own line breaks, and collapsing them would run the label
  // into the text and turn a formatted extract into a wall.
  const paragraphs = passageHolder.passage.map((paragraph) => (
    <p
      key={paragraph}
      className={cn("mt-3 whitespace-pre-wrap first:mt-0", PASSAGE_TEXT)}
    >
      <PassageText text={paragraph} />
    </p>
  ));

  // Teacher exercise-detail passes no children — the question renders in its own
  // card elsewhere, so here the passage is a plain stacked card.
  if (!children) {
    return (
      <div className="mb-4">
        {header}
        {wordBankPanel}
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className={cn("flex items-center gap-2 border-b bg-muted/30 px-4 py-2.5 text-foreground", PASSAGE_TITLE)}>
            <BookOpen className="size-4" />
            {passageHolder.passage_title || t("exercise.renderer.passage", "Passage")}
          </div>
          <div className="max-h-72 overflow-y-auto p-5">{paragraphs}</div>
        </div>
      </div>
    );
  }

  // Side by side (the runner): the passage is a chrome-less column that fills
  // the left half of the content pane and never scrolls out of view — only its
  // own body scrolls. Below lg it falls back to a capped, hideable block stacked
  // above the question.
  //
  // The column takes its height from the grid, which takes what the shell's
  // fixed viewport left it (`.runner-passage-column`, index.css), not from a
  // `100dvh` calculation, which would be wrong whenever something sits above it
  // (the preview's banner) and cut the passage's last lines off under the
  // bottom bar.
  const passageColumn = (
    <div {...passageAnchor} className="runner-passage-column">
      {/* A card, so the passage reads as its own panel beside the questions. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
        <PassageCardHeader
          title={passageHolder.passage_title}
          owner={{ level: passageLevel, key: passageHolder.appsheet_key }}
        >
            {bothPassages ? (
              <div role="tablist" className="flex shrink-0 rounded-full bg-muted p-0.5 text-xs font-bold">
                {[
                  { part: false, label: t("exercise.edit.sectionPassage", "Section passage") },
                  { part: true, label: t("exercise.edit.partPassage", "Part passage") },
                ].map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    role="tab"
                    aria-selected={showPart === tab.part}
                    onClick={() => setShowPart(tab.part)}
                    className={cn(
                      "rounded-full px-2.5 py-1 transition-colors",
                      showPart === tab.part ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : null}
            {/* The part's passage is showing, so the page's one Add passage
                isn't: the section's own is offered here, and replaces it. */}
            {editor && passageLevel === "part" && section && !preferPartPassage && !filled(section) ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => add(section.appsheet_key)}>
                <Plus className="size-4" />
                {t("exercise.edit.addSectionPassage", "Add Section Passage")}
              </Button>
            ) : null}
            {editor ? (
              <Button
                type="button"
                size="sm"
                variant={passageEditing ? "default" : "outline"}
                onClick={() => setPassageEditing((value) => !value)}
              >
                {passageEditing ? t("exercise.edit.done", "Done") : t("exercise.edit.editPassage", "Edit Passage")}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="lg:hidden"
              onClick={() => setShowPassage((current) => !current)}
            >
              {showPassage ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              {showPassage ? t("exercise.renderer.hide", "Hide") : t("exercise.renderer.show", "Show")}
            </Button>
        </PassageCardHeader>
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto p-5",
            "max-lg:max-h-80",
            !showPassage && "hidden lg:block",
          )}
        >
          {editor && (passageEditing || !filled(passageHolder)) ? (
            // After "Edit passage" it is typed into where it sits; Enter starts
            // a new paragraph.
            <p className={cn("whitespace-pre-wrap", PASSAGE_TEXT)}>
              <EditableText
                value={passageHolder.passage.join("\n\n")}
                multiline
                label={t("exercise.edit.passageText", "Passage text")}
                placeholder={t("exercise.edit.passagePlaceholder", "Type or paste the passage")}
                onChange={(value) => {
                  const paragraphs = value.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
                  editor.onPassageChange(passageHolder.appsheet_key, paragraphs.length ? paragraphs : [value]);
                }}
              />
            </p>
          ) : (
            <AnnotatablePassage
              paragraphs={passageHolder.passage}
              enable={enableAnnotations && !editor}
              scopeKey={`p:${passageHolder.appsheet_key}`}
            />
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {header}
      {adders}
      {wordBankPanel}
      {/* `lg:min-h-0 lg:flex-1`: at the side-by-side breakpoint the content pane
          is a flex column, so this takes the height left below anything above it
          — a header, a word bank, the preview's banner — and the two columns
          scroll within that rather than past the bottom bar. */}
      <div className="grid items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:items-stretch lg:gap-8">
        {passageColumn}
        <div
          ref={questionsRef}
          data-runner-scroll
          className="runner-questions-column min-w-0 pb-8"
        >
          {children}
        {footer}
        </div>
      </div>
    </>
  );
}
