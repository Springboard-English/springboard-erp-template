import { PASSAGE_TEXT } from "../lib/type-scale";
import { createContext, useContext, useState, type ReactNode } from "react";

import { useI18n } from "../../context/I18nContext";
import { rootBank } from "../lib/collection-info";
import { pageLayout, taskStub, type PageTask, type RunPage } from "../lib/exercise-pages";
import type { ExerciseAnswer, ExerciseNode } from "../lib/exercises";
import { showMatchingLegend } from "../lib/matching-legend";
import type { CollectionStub } from "../types";
import { CollectionContext } from "./collection-context";
import { PassageCardHeader } from "./passage-card-header";
import { PassageText } from "./passage-text";
import { TopicPoolProvider } from "./topic-pool";
import { ClozeSection, type ClozeNode } from "./cloze-section";
import {
  GappedTextSection,
  type GappedChoiceNode,
} from "./gapped-text-section";
import {
  ErrorHuntSection,
  type ErrorHuntNode,
} from "./error-hunt-section";
import {
  JumbledParagraphs,
  type JumbledNode,
} from "./jumbled-paragraphs";
import {
  MatchingButtons,
  type MatchingNode,
} from "./matching-buttons";
import {
  MultiSelectSection,
  type MultiSelectNode,
} from "./multi-select-section";
import { ExerciseRenderer } from "./exercise-renderer";
import { HighlightScope } from "./highlighter";
import {
  EditableText,
  MarkerReorderProvider,
  PoolEditProvider,
  QuestionNumberProvider,
  useExerciseEditor,
  useMarkerReorder,
  useMarkerReorderTarget,
} from "./exercise-edit";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";

// In the editor a section's own text reads as the student sees it until "Edit
// text"; this says whether it is being typed into.
const TextEditing = createContext(false);
// Flips `TextEditing`, for a layout that draws its own "Edit passage" in its
// passage card's header instead of the page's "Edit text" above it.
const ToggleTextEditing = createContext<(() => void) | null>(null);
import { answerFromKey, keyFromAnswer } from "../lib/answer-key-bridge";
import { joinPassage, typedParagraphs } from "../lib/passage";

// ONE screen of the student-facing activity, and the single source of truth for
// what a student sees on it.
//
// The student runner and the teacher's preview both render through here, so a
// teacher signs off on exactly the activity the student gets; only the things
// that genuinely differ (where the answers go, the timer,
// the fullscreen lock, proctoring) stay on the screens themselves.
//
// The page shapes and the grouping rule are in `lib/exercise-pages.ts`, pure and
// tested; this is only their presentation.

/**
 * The section's passage title and its own text, at the top of the questions
 * column, where the layout leaves them nowhere else. The instruction lives in
 * the runner heading's drop-down (the top bar shows its first line).
 *
 * `ownsText` is for a layout that draws the section's passage itself (cloze,
 * gapped text, error hunt, jumbled): the side column then holds the PART's
 * passage, so the section's passage title would otherwise show nowhere. `showPassage` is
 * for the one of those whose component does not draw the passage at all.
 */
function SectionLead({
  stub,
  ownsText = false,
  showPassage = false,
}: {
  stub: CollectionStub | null;
  ownsText?: boolean;
  showPassage?: boolean;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const textEditing = useContext(TextEditing);
  const section = taskStub(stub);
  const title = ownsText ? (section?.passage_title?.trim() ?? "") : "";
  const paragraphs = showPassage ? (section?.passage ?? []) : [];
  // The section's instruction is not repeated here: it is read (and, in the
  // editor, edited) in the runner heading's drop-down, which shows its first line.
  // In the editor a section that draws its own text always names it, so its
  // title can be added.
  const named = Boolean(editor && section && ownsText);
  if (!title && paragraphs.length === 0 && !named) return null;
  // In the editor the text is typed into where the student reads it.
  const editText =
    editor && section && textEditing
      ? (value: string) => editor.onPassageChange(section.appsheet_key, typedParagraphs(value))
      : null;
  return (
    <div className="mb-5 space-y-3">
      {title || paragraphs.length || named ? (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          {title || named ? (
            <PassageCardHeader
              title={title}
              owner={section ? { level: section.kind === "part" ? "part" : "section", key: section.appsheet_key } : undefined}
            />
          ) : null}
          {(paragraphs.length || showPassage) && editText ? (
            <p className={cn("whitespace-pre-wrap p-5", PASSAGE_TEXT)}>
              <EditableText
                value={joinPassage(paragraphs)}
                multiline
                label={t("exercise.edit.passageText", "Passage text")}
                onChange={editText}
              />
            </p>
          ) : paragraphs.length ? (
            <div className="p-5">
              {paragraphs.map((paragraph, index) => (
                <p
                  key={index}
                  className={cn("mt-3 whitespace-pre-wrap first:mt-0", PASSAGE_TEXT)}
                >
                  <PassageText text={paragraph} />
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A paired-matching page: each task's own instruction over the multiple
 * matching it already is, side by side from `md` and stacked on a phone, so
 * both tasks are answerable while one recording plays. Each task keeps its own
 * pool, edited in place through its own `PoolEditProvider`.
 */
function PairedMatching({
  tasks,
  nodes,
  answers,
  onChange,
  hasPassage,
}: {
  tasks: PageTask[];
  nodes: ExerciseNode[];
  answers: Record<string, ExerciseAnswer>;
  onChange: (nodeId: string, value: ExerciseAnswer) => void;
  hasPassage: boolean;
}) {
  return (
    // Two columns only with the page to themselves: beside a passage column
    // each would be too narrow for a row of letters.
    <div className={cn("grid gap-6", !hasPassage && "md:grid-cols-2")}>
      {tasks.map((task) => {
        const taskNodes = task.nodeIndices.map((i) => nodes[i]).filter(Boolean) as MatchingNode[];
        const instruction = task.stub.instruction?.trim();
        return (
          <section key={task.stub.appsheet_key} className="min-w-0 space-y-3">
            {/* The runner heading shows only the first task's instruction, so
                each column prints its own: it says what the letters mean. */}
            {instruction ? (
              <p className="whitespace-pre-line text-sm leading-6 text-foreground">{instruction}</p>
            ) : null}
            <PoolEditProvider nodes={taskNodes}>
              <MatchingButtons
                nodes={taskNodes}
                numbers={task.nodeIndices.map((i) => i + 1)}
                answers={answers}
                onChange={onChange}
                showLegend={showMatchingLegend(taskNodes[0]?.content.options ?? [], hasPassage)}
                narrow={!hasPassage}
              />
            </PoolEditProvider>
          </section>
        );
      })}
    </div>
  );
}

interface ExercisePageProps {
  page: RunPage;
  /** The whole test's nodes; the page indexes into them. */
  nodes: ExerciseNode[];
  answers: Record<string, ExerciseAnswer>;
  onChange: (nodeId: string, value: ExerciseAnswer) => void;
  /** Let the student highlight and take notes on the side-by-side passage. */
  enableAnnotations?: boolean;
}

/**
 * One page. Its recordings are the player bar's to show (`RecordingBar`), which
 * lists those over the page, plays them and marks a page as one with audio.
 */
export function ExercisePage(props: ExercisePageProps) {
  return <PageBody {...props} />;
}

/**
 * The page's body: its part/section context wrapping whichever of the three
 * presentations it needs.
 *
 * `hideHeader` because both callers lift the part/section heading into the top
 * bar (`RunnerHeading`); rendering it here too would duplicate it.
 */
function PageBody(props: ExercisePageProps) {
  const editor = useExerciseEditor();
  return editor ? <EditPageBody {...props} /> : <AnswerPageBody {...props} />;
}

/**
 * The page in edit mode: the student's own page, answered with each
 * question's key. Answering sets the key and question text edits in place in
 * the renderers, the section's own text included: it is typed into where the
 * student reads it, between the gaps, blanks and marked mistakes.
 */
function EditPageBody(props: ExercisePageProps) {
  const editor = useExerciseEditor();
  const { page, nodes } = props;
  const pageNodes = page.nodeIndices.map((i) => nodes[i]).filter(Boolean);
  const layout = pageLayout(page, nodes);
  const section = taskStub(page.stub);
  const huntText = layout.kind === "error-hunt" ? joinPassage(section?.passage ?? []) : null;
  const pooled = layout.kind === "multi-select";
  const [textEditing, setTextEditing] = useState(false);
  // Error hunts, gapped text and jumbled paragraphs print the section's own
  // text in the task: read-only until "Edit text". Offered with no text yet
  // too, or a section imported or made without one could never get one.
  const ownText =
    !!section &&
    (layout.kind === "error-hunt" || layout.kind === "gapped-text" || layout.kind === "jumbled-paragraph");
  const { t } = useI18n();
  if (!editor) return null;

  // "Choose several" hands every question the group's whole selection.
  const keyed = pageNodes.map((node) => answerFromKey(node));
  const answers: Record<string, ExerciseAnswer> = {};
  pageNodes.forEach((node, k) => {
    answers[node.id] = pooled ? keyed.filter((id): id is string => typeof id === "string") : keyed[k];
  });
  const onChange = (nodeId: string, value: ExerciseAnswer) => {
    editor.onSelect(nodeId);
    if (pooled) {
      const picked = Array.isArray(value) ? value : [];
      pageNodes.forEach((node, k) => editor.onNodeChange(node.id, keyFromAnswer(node, picked[k] ?? "")));
      return;
    }
    const node = pageNodes.find((candidate) => candidate.id === nodeId);
    if (node) editor.onNodeChange(nodeId, keyFromAnswer(node, value, huntText));
  };

  // Sections whose questions all draw from one lettered list.
  const pooledLayout =
    layout.kind === "gapped-text" ||
    layout.kind === "multiple-matching" ||
    layout.kind === "jumbled-paragraph" ||
    layout.kind === "multi-select";

  return (
    // A pooled section's option list is edited where the student's task prints
    // it, and its "Add option" sits at the end of that list.
    <PoolEditProvider nodes={pooledLayout ? pageNodes : []}>
      <TextEditing.Provider value={ownText && textEditing}>
      <ToggleTextEditing.Provider value={ownText ? () => setTextEditing((value) => !value) : null}>
        {/* A gapped text's passage card carries its own toggle. */}
        {ownText && layout.kind !== "gapped-text" && layout.kind !== "error-hunt" ? (
          <div className="mb-3 flex justify-end">
            <Button
              type="button"
              size="sm"
              variant={textEditing ? "default" : "outline"}
              onClick={() => setTextEditing((value) => !value)}
            >
              {textEditing ? t("exercise.edit.done", "Done") : t("exercise.edit.editText", "Edit text")}
            </Button>
          </div>
        ) : null}
        <AnswerPageBody {...props} answers={answers} onChange={onChange} enableAnnotations={false} />
      </ToggleTextEditing.Provider>
      </TextEditing.Provider>
    </PoolEditProvider>
  );
}

/**
 * The page as the student answers it, and in the editor the drag-to-reorder
 * its section's question markers share.
 */
function AnswerPageBody(props: ExercisePageProps) {
  const editor = useExerciseEditor();
  const { page, nodes } = props;
  const pageNodes = page.nodeIndices.map((i) => nodes[i]).filter(Boolean);
  const layout = pageLayout(page, nodes);
  const editKey = editor ? taskStub(page.stub)?.appsheet_key : undefined;
  // A section's question cards and matching rows reorder by dragging their
  // markers. Blanks, gaps, marked mistakes and jumbled pieces stay where the
  // passage puts them.
  const reorderable =
    editKey !== undefined &&
    layout.kind !== "cloze" &&
    layout.kind !== "error-hunt" &&
    layout.kind !== "gapped-text" &&
    layout.kind !== "jumbled-paragraph" &&
    layout.kind !== "multi-select" &&
    layout.kind !== "paired-matching";
  const reorder = useMarkerReorder(reorderable ? pageNodes.map((node) => node.id) : [], editKey ?? null);
  return (
    <MarkerReorderProvider reorder={reorder}>
      <AnswerPageLayouts {...props} />
    </MarkerReorderProvider>
  );
}

/** The page's questions, drawn by the layout its section calls for. */
function AnswerPageLayouts({ page, nodes, answers, onChange, enableAnnotations }: ExercisePageProps) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const pageNodes = page.nodeIndices.map((i) => nodes[i]).filter(Boolean);
  const numbers = page.nodeIndices.map((i) => i + 1);
  const layout = pageLayout(page, nodes);
  // In the editor, the section's key. The cloze has its own Edit passage
  // toggle; the hunt and gapped text are typed into only after "Edit text".
  const editKey = editor ? taskStub(page.stub)?.appsheet_key : undefined;
  // A part that holds its task itself: its passage IS the task's text, so no
  // reading passage sits beside a cloze or hunt drawn from it.
  const partTask = page.stub?.kind === "part" && taskStub(page.stub) !== null;
  const textEditing = useContext(TextEditing);
  const toggleTextEditing = useContext(ToggleTextEditing);
  const textKey = textEditing ? editKey : undefined;
  const reorder = useMarkerReorderTarget();
  // The questions column is highlightable too — instructions, labels, prompts.
  // Its highlights are saved per page, named by the page's first question: React
  // reuses text nodes across pages of the same layout, so a range kept across
  // the turn would land on the next page's words.
  const scoped = (body: ReactNode) => (
    <HighlightScope enable={enableAnnotations} scopeKey={`q:${pageNodes[0]?.id ?? ""}`}>
      {body}
    </HighlightScope>
  );

  if (layout.kind === "cloze") {
    return (
      // Section summary is the cloze; the part reading passage (if any) stays in
      // the side-by-side column, untouched.
      <CollectionContext
        stub={page.stub}
        hideHeader
        preferPartPassage={!partTask}
        hidePassage={partTask}
        enableAnnotations={enableAnnotations}
      >
        {scoped(
          <>
            {/* The cloze's card carries its passage title in its own top bar. */}
            <ClozeSection
              title={taskStub(page.stub)?.passage_title ?? null}
              editKey={editKey}
              editLevel={partTask ? "part" : "section"}
              passage={page.stub?.passage ?? null}
              nodes={pageNodes as ClozeNode[]}
              numbers={numbers}
              answers={answers}
              onChange={onChange}
              rootBank={rootBank(page.stub?.info)}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  if (layout.kind === "error-hunt") {
    return (
      // `preferPartPassage`: the hunt draws the section's own passage itself
      // (that IS the exercise), so only a part-level reading passage belongs in
      // the side column.
      <CollectionContext
        stub={page.stub}
        hideHeader
        preferPartPassage={!partTask}
        hidePassage={partTask}
        enableAnnotations={enableAnnotations}
      >
        {scoped(
          <>
            {/* The hunt's card carries its passage title and Edit passage. */}
            <ErrorHuntSection
              editKey={textKey}
              title={taskStub(page.stub)?.passage_title ?? null}
              owner={editKey ? { level: page.stub?.kind === "part" ? "part" : "section", key: editKey } : undefined}
              headerAction={
                toggleTextEditing ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={textEditing ? "default" : "outline"}
                    onClick={toggleTextEditing}
                  >
                    {textEditing ? t("exercise.edit.done", "Done") : t("exercise.edit.editPassage", "Edit passage")}
                  </Button>
                ) : null
              }
              passage={page.stub?.passage ?? null}
              nodes={pageNodes as ErrorHuntNode[]}
              numbers={numbers}
              answers={answers}
              onChange={onChange}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  if (layout.kind === "gapped-text") {
    return (
      // `hidePassage`: the task is the passage with its gaps beside the pool,
      // and takes the page's whole width; a reading passage beside it would
      // squeeze it out of dragging.
      <CollectionContext stub={page.stub} hideHeader hidePassage enableAnnotations={enableAnnotations}>
        {scoped(
          <>
            {/* The passage title is in the passage card's own header. */}
            <GappedTextSection
              title={taskStub(page.stub)?.passage_title ?? null}
              owner={editKey ? { level: page.stub?.kind === "part" ? "part" : "section", key: editKey } : undefined}
              headerAction={
                toggleTextEditing ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={textEditing ? "default" : "outline"}
                    onClick={toggleTextEditing}
                  >
                    {textEditing ? t("exercise.edit.done", "Done") : t("exercise.edit.editPassage", "Edit passage")}
                  </Button>
                ) : null
              }
              onTextChange={
                editor && textKey ? (text) => editor.onPassageChange(textKey, typedParagraphs(text)) : undefined
              }
              passage={page.stub?.passage ?? null}
              nodes={pageNodes as GappedChoiceNode[]}
              numbers={numbers}
              answers={answers}
              onChange={onChange}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  if (layout.kind === "multi-select") {
    return (
      <CollectionContext stub={page.stub} hideHeader enableAnnotations={enableAnnotations}>
        {scoped(
          <>
            <SectionLead stub={page.stub} />
            <MultiSelectSection
              nodes={pageNodes as MultiSelectNode[]}
              numbers={numbers}
              answers={answers}
              onChange={onChange}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  if (layout.kind === "multiple-matching") {
    return (
      <CollectionContext stub={page.stub} hideHeader enableAnnotations={enableAnnotations}>
        {scoped(
          <>
            <SectionLead stub={page.stub} />
            <MatchingButtons
              nodes={pageNodes as MatchingNode[]}
              numbers={numbers}
              answers={answers}
              onChange={onChange}
              // Dropped only when the passage IS the lettered list — the labels
              // are bare letters. Headings under a passage need it; see
              // matching-legend.
              showLegend={showMatchingLegend(
                (pageNodes[0] as MatchingNode | undefined)?.content.options ?? [],
                layout.hasPassage,
              )}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  if (layout.kind === "paired-matching") {
    return (
      <CollectionContext stub={page.stub} hideHeader enableAnnotations={enableAnnotations}>
        {scoped(
          <>
            <SectionLead stub={page.stub} />
            <PairedMatching
              tasks={page.tasks ?? []}
              nodes={nodes}
              answers={answers}
              onChange={onChange}
              hasPassage={layout.hasPassage}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  if (layout.kind === "jumbled-paragraph") {
    return (
      // The pieces and their pool take the page's whole width, as a gapped text's do.
      <CollectionContext stub={page.stub} hideHeader hidePassage enableAnnotations={enableAnnotations}>
        {/* A jumbled section's OWN text — an opening paragraph the paper keeps
            in place as the example — shows here: the component draws only
            the pieces. */}
        {scoped(
          <>
            <SectionLead stub={page.stub} ownsText showPassage />
            <JumbledParagraphs
              nodes={pageNodes as JumbledNode[]}
              numbers={numbers}
              answers={answers}
              onChange={onChange}
            />
          </>,
        )}
      </CollectionContext>
    );
  }

  // A speaking topic pool's question shows its topic (or, editing, the pool's list).
  const poolKey = page.stub?.kind === "section" && page.stub.info?.layout === "topic-pool" ? page.stub.appsheet_key : null;
  return (
    <CollectionContext stub={page.stub} hideHeader enableAnnotations={enableAnnotations}>
      {scoped(
        <TopicPoolProvider sectionKey={poolKey}>
          <SectionLead stub={page.stub} />
          <div className="space-y-6">
            {pageNodes.map((node, k) => (
              <div
                key={node.id}
                {...reorder?.target(node.id)}
                className={cn(reorder?.over === node.id && "rounded-xl outline-2 outline-offset-4 outline-ink-300")}
              >
                {/* Each question carries its number as the chip at its card's
                    top left (in the editor, its marker). */}
                <QuestionNumberProvider number={numbers[k]}>
                  <ExerciseRenderer
                    node={node}
                    mode="practice"
                    value={answers[node.id]}
                    onChange={(value) => onChange(node.id, value)}
                    rootBank={rootBank(page.stub?.info)}
                  />
                </QuestionNumberProvider>
              </div>
            ))}
          </div>
        </TopicPoolProvider>,
      )}
    </CollectionContext>
  );
}
