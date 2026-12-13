import { PASSAGE_TEXT } from "../lib/type-scale";
import {
  Fragment,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { ChevronDown, GripVertical, ImagePlus, Loader2, Pencil, Plus, Settings2, X } from "lucide-react";

import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { Textarea } from "../../components/ui/textarea";
import { useI18n } from "../../context/I18nContext";
import { fieldHeight, touchHitArea } from "../../lib/touchTarget";
import { cn } from "../../lib/utils";
import {
  QUESTION_TYPE_DESCRIPTIONS,
  QUESTION_TYPE_LABELS,
  SKILL_LABELS,
  questionTypeSchema,
  skillTagSchema,
  type ExerciseNode,
  type QuestionType,
  type SkillTag,
} from "../lib/exercises";
import type { CollectionInfo } from "../types";
import { SearchableSelect } from "../../components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { valueLabel } from "../i18n";
import { PassageText } from "./passage-text";

// Edit mode for the runner page.
//
// A teacher edits a paper on the screen a student sits it on. When an
// `ExerciseEditProvider` wraps `ExercisePage`, the page draws the same student
// renderers, answered with the question's key: answering one sets its key
// (see `lib/answer-key-bridge.ts`), its text edits in place (`EditableText`),
// passages edit by paragraph and cloze blanks can be dragged between words.
// Nothing here saves: every change goes to the host, which holds the drafts
// and the pending-changes bar.

/** What the host supplies to put the runner page in edit mode. */
export interface ExerciseEditor {
  /** The question being edited, highlighted wherever the page shows it. */
  selectedId: string | null;
  onSelect: (nodeId: string) => void;
  /** A question changed: its text, or its key from an answer given on it. */
  onNodeChange: (nodeId: string, node: ExerciseNode) => void;
  /** A collection's passage changed: its key and every paragraph. */
  onPassageChange: (collectionKey: string, passage: string[]) => void;
  /** A part's or section's passage title changed. Without it the title is read-only. */
  onPassageTitleChange?: (collectionKey: string, title: string) => void;
  /**
   * A section's `info` changed where the page shows it (its word bank).
   * Without it the bank is read-only.
   */
  onSectionInfoChange?: (collectionKey: string, info: CollectionInfo | null) => void;
  /**
   * What ends the page's question list in edit mode (the host's New
   * question), inside the questions' own scroll rather than pinned below it.
   */
  questionsFooter?: ReactNode;
  /**
   * A cloze blank moved. The section's new passage, and its questions' ids in
   * their new order, which is the order of the `{gap}` tokens.
   */
  onBlanksMove: (collectionKey: string, passage: string[], order: string[]) => void;
  /** The host's controls beside a question's marks (its settings button). */
  questionTools?: (node: ExerciseNode) => ReactNode;
  /**
   * The rest of a question's settings (accepted answers, rules, explanation,
   * tags), shown in its settings dialog under its type and marks.
   */
  questionDetails?: (node: ExerciseNode) => ReactNode;
  /** Takes a question off (the import discards it; a saved test removes it on save). */
  onRemoveQuestion?: (nodeId: string) => void;
  /** What of a question's type and marks may change here; see `QuestionMeta`. */
  questionMeta?: (node: ExerciseNode) => QuestionMeta;
  /**
   * A section's questions dragged into a new order by their markers: the
   * section's key and its question ids in the new order. Without it the
   * markers offer no drag.
   */
  onQuestionsReorder?: (collectionKey: string | null, orderedNodeIds: string[]) => void;
  /**
   * Stores a picture for an option and answers its key and a URL to show it.
   * Without it, options offer no picture controls.
   */
  uploadOptionImage?: (file: File) => Promise<{ image_key: string; url: string }>;
  /**
   * A speaking topic pool's topics, by section key, and where a change to them
   * goes. Null while the host doesn't have them; omitted, the pool's speaking
   * question says the topics are set in the section's settings.
   */
  topicPrompts?: (sectionKey: string) => TopicPromptsEdit | null;
}

/** A topic pool's topics as the editor shows them, and their setter. */
export interface TopicPromptsEdit {
  prompts: string[];
  onChange: (prompts: string[]) => void;
}

/** A question's type and marks as the host lets them change. */
export interface QuestionMeta {
  /** Swaps the question for a blank of another type; omitted keeps the type. */
  retype?: (type: QuestionType) => void;
  /** The marks shown on the question: a test's own, or the library default. */
  points: number | null;
  onPointsChange?: (points: number) => void;
  /** Set aside (a discarded import question): drawn faded, its number struck. */
  discarded?: boolean;
}

const EditContext = createContext<ExerciseEditor | null>(null);

/** Put every `ExercisePage` below in edit mode. */
export function ExerciseEditProvider({ editor, children }: { editor: ExerciseEditor; children: ReactNode }) {
  return <EditContext.Provider value={editor}>{children}</EditContext.Provider>;
}

/** The editor when the page is in edit mode, else null. */
export function useExerciseEditor(): ExerciseEditor | null {
  return useContext(EditContext);
}

/**
 * A setter for a question's content fields in edit mode, or null outside it.
 * Renderers use it to make their text editable in place.
 */
export function useNodeEdit(node: ExerciseNode): ((patch: Record<string, unknown>) => void) | null {
  const editor = useExerciseEditor();
  if (!editor) return null;
  return (patch) =>
    editor.onNodeChange(node.id, { ...node, content: { ...node.content, ...patch } } as ExerciseNode);
}

/**
 * A piece of a question's printed text: plain text for a student, and in edit
 * mode the same words as an editable span that flows and wraps exactly like
 * the printed sentence, so editing keeps the student's line layout.
 */
export function EditableText({
  value,
  onChange,
  placeholder,
  label,
  className,
  multiline = false,
  spanProps,
}: {
  value: string;
  /** Omitted outside edit mode, which prints the text. */
  onChange?: ((value: string) => void) | null;
  placeholder?: string;
  label: string;
  className?: string;
  /** Kept for callers; the span is always inline now. */
  inline?: boolean;
  /** Enter starts a new paragraph (a blank line) instead of being ignored. */
  multiline?: boolean;
  /** Extra handlers for the span (a cloze's drops and word picks). */
  spanProps?: HTMLAttributes<HTMLSpanElement>;
}) {
  if (!onChange) return <>{value}</>;
  return (
    <InlineEditable
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      label={label}
      className={className}
      multiline={multiline}
      spanProps={spanProps}
    />
  );
}

/** The editable span behind `EditableText`: plain text in, plain text out. */
function InlineEditable({
  value,
  onChange,
  placeholder,
  label,
  className,
  multiline = false,
  spanProps,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  className?: string;
  multiline?: boolean;
  spanProps?: HTMLAttributes<HTMLSpanElement>;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  // Written only when the text differs, so typing never moves the caret.
  useEffect(() => {
    const element = ref.current;
    if (element && element.textContent !== value) element.textContent = value;
  }, [value]);
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();
  return (
    <span
      {...spanProps}
      ref={ref}
      role="textbox"
      tabIndex={0}
      aria-label={label}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      data-placeholder={placeholder ?? label}
      onInput={(event) => onChange(event.currentTarget.textContent ?? "")}
      // Inside a choice row or a draggable piece, a click or drag would also act on it.
      onClick={(event) => {
        spanProps?.onClick?.(event);
        stop(event);
      }}
      onPointerDown={stop}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== "Enter") return;
        event.preventDefault();
        // A new paragraph is a blank line in the stored text.
        if (multiline) document.execCommand("insertText", false, "\n\n");
      }}
      className={cn(
        // A mouse shows the dashed underline on hover and focus only, so a page
        // of questions reads as text; touch has no hover and keeps it.
        "cursor-text rounded-sm decoration-ink-300 decoration-dashed underline-offset-4 outline-none [text-decoration-line:underline] pointer-fine:[text-decoration-line:none] pointer-fine:hover:[text-decoration-line:underline] pointer-fine:focus:[text-decoration-line:underline] hover:decoration-rose-400 focus:bg-rose-50 focus:decoration-rose-500",
        // An empty field is a hint, not content: lighter and thinner than the
        // words around it, and always underlined so it can be found.
        "empty:[text-decoration-line:underline] empty:before:font-medium empty:before:text-ink-300 empty:before:content-[attr(data-placeholder)]",
        className,
      )}
    />
  );
}

/** One choice as an option list stores it. */
export interface EditableOption {
  id: string;
  label: string;
  image_key?: string;
  image_url?: string;
}

/** A pooled section's one option list and how to change it for every question. */
export interface PoolEdit {
  options: EditableOption[];
  write: (next: EditableOption[]) => void;
}

const PoolEditContext = createContext<PoolEdit | null>(null);

/**
 * Makes the option list of a pooled section (gapped text, matching, jumbled,
 * "choose several") editable where the student's renderer prints it. Each
 * question stores a copy, so every change goes to all of them; a removed
 * option clears the key of a question that pointed at it.
 */
export function PoolEditProvider({ nodes, children }: { nodes: ExerciseNode[]; children: ReactNode }) {
  const editor = useExerciseEditor();
  const first = nodes.find((node) => node.type === "mcq");
  if (!editor || !first || first.type !== "mcq") return <>{children}</>;
  const value: PoolEdit = {
    options: first.content.options as EditableOption[],
    write: (next) => {
      const ids = new Set(next.map((option) => option.id));
      for (const node of nodes) {
        if (node.type !== "mcq") continue;
        const keep = node.content.correct_option_id && ids.has(node.content.correct_option_id);
        editor.onNodeChange(node.id, {
          ...node,
          content: {
            ...node.content,
            options: next.map((option) => ({ ...option })),
            correct_option_id: keep ? node.content.correct_option_id : "",
          },
        } as ExerciseNode);
      }
    },
  };
  return <PoolEditContext.Provider value={value}>{children}</PoolEditContext.Provider>;
}

/** The pooled section's options in edit mode, else null. */
export function usePoolEdit(): PoolEdit | null {
  return useContext(PoolEditContext);
}

/**
 * One pooled option's label where a renderer prints it: the printed label for a
 * student, and in edit mode the label typed in place with its picture and
 * remove controls beside it.
 */
export function PoolOptionLabel({
  id,
  label,
  letter,
  row = false,
}: {
  id: string;
  label: string;
  letter: string;
  /** A full-width option row: the text takes the line and the controls sit at its right end. */
  row?: boolean;
}) {
  const { t } = useI18n();
  const pool = usePoolEdit();
  if (!pool) return <>{label}</>;
  const option = pool.options.find((candidate) => candidate.id === id);
  if (!option) return <>{label}</>;
  const replace = (next: EditableOption) => pool.write(pool.options.map((other) => (other.id === id ? next : other)));
  const text = (
    <EditableText
      value={option.label}
      label={t("exercise.renderer.optionAria", "Option {letter}", { letter })}
      onChange={(next) => replace({ ...option, label: next })}
    />
  );
  const Wrap = row ? "span" : Fragment;
  return (
    // Centred: the controls are taller than a line of text, and the row's letter is centred too.
    <Wrap {...(row ? { className: "flex w-full items-center gap-2" } : {})}>
      {row ? <span className="min-w-0 flex-1">{text}</span> : text}
      <span className={cn("inline-flex align-middle", row ? "ml-auto shrink-0" : "ml-1")}>
        <OptionImageControls option={option} letter={letter} onChange={replace} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={t("exercise.edit.removeOption", "Remove option {letter}", { letter })}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            pool.write(pool.options.filter((other) => other.id !== id));
          }}
        >
          <X className="size-4" />
        </Button>
      </span>
    </Wrap>
  );
}

/**
 * An add control drawn as one more row of the list it adds to: the same shape
 * and size as its rows, a dashed outline, a "+" where the row's letter or
 * number sits. `className` gives the row's own shape (radius, padding, text).
 */
export function AddRow({
  label,
  onClick,
  className,
  chipClassName,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  /** The "+" chip's shape, matching the rows' letter chip. */
  chipClassName?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-center gap-3 border-2 border-dashed border-border bg-transparent text-center font-semibold text-muted-foreground transition-colors hover:border-rose-300 hover:text-foreground",
        className ?? "rounded-xl p-2.5 text-sm",
      )}
    >
      <span className={cn("grid shrink-0 place-items-center bg-muted text-ink-700", chipClassName ?? "size-5 rounded")}>
        <Plus className="size-3.5" />
      </span>
      {label}
    </button>
  );
}

/** "Add option" as the last row of a pooled section's list, in edit mode only. */
export function PoolAddOption({ className, chipClassName }: { className?: string; chipClassName?: string }) {
  const { t } = useI18n();
  const pool = usePoolEdit();
  if (!pool) return null;
  return (
    <AddRow
      className={className}
      chipClassName={chipClassName}
      label={t("exercise.edit.addOption", "Add option")}
      onClick={() => {
        let n = pool.options.length + 1;
        while (pool.options.some((option) => option.id === `opt-${n}`)) n += 1;
        pool.write([...pool.options, { id: `opt-${n}`, label: "" }]);
      }}
    />
  );
}

/**
 * A passage, each paragraph editable in place. `{gap}` tokens show as written,
 * so a teacher editing a cloze can see and keep them; prose views print blanks.
 */
export function EditablePassage({
  collectionKey,
  paragraphs,
  className,
}: {
  collectionKey: string;
  paragraphs: string[];
  className?: string;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const [editing, setEditing] = useState<number | null>(null);
  if (!editor) return null;
  const change = (index: number, value: string) => {
    const next = [...paragraphs];
    next[index] = value;
    editor.onPassageChange(collectionKey, next);
  };
  const remove = (index: number) => {
    editor.onPassageChange(
      collectionKey,
      paragraphs.filter((_, at) => at !== index),
    );
    setEditing(null);
  };
  return (
    <div className={cn("space-y-3", className)}>
      {paragraphs.map((paragraph, index) =>
        editing === index ? (
          <div key={index} className="space-y-2 rounded-xl border-2 border-dashed border-teal-300 p-2">
            <Textarea
              autoFocus
              aria-label={t("exercise.edit.paragraph", "Paragraph {n}", { n: index + 1 })}
              value={paragraph}
              onChange={(event) => change(index, event.target.value)}
              className="min-h-32 text-base leading-7"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" className="text-error" onClick={() => remove(index)}>
                {t("exercise.edit.removeParagraph", "Remove Paragraph")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
                {t("exercise.edit.done", "Done")}
              </Button>
            </div>
          </div>
        ) : (
          <div key={index} className="group relative rounded-xl border border-dashed border-transparent p-1 hover:border-border">
            <p className={cn("whitespace-pre-wrap pr-10", PASSAGE_TEXT)}>
              <PassageText text={paragraph} />
            </p>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("exercise.edit.editParagraph", "Edit paragraph {n}", { n: index + 1 })}
              onClick={() => setEditing(index)}
              className="absolute right-0 top-0 size-8 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <Pencil className="size-4" />
            </Button>
          </div>
        ),
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          editor.onPassageChange(collectionKey, [...paragraphs, ""]);
          setEditing(paragraphs.length);
        }}
      >
        {t("exercise.edit.addParagraph", "Add Paragraph")}
      </Button>
    </div>
  );
}

/** A question's `prompt`, printed, or editable in place in edit mode. */
export function EditablePrompt({ node }: { node: ExerciseNode & { content: { prompt: string } } }) {
  const { t } = useI18n();
  const edit = useNodeEdit(node);
  return (
    <EditableText
      value={node.content.prompt}
      onChange={edit && ((next) => edit({ prompt: next }))}
      label={t("exercise.edit.prompt", "Question")}
    />
  );
}

/**
 * Add, replace or remove an option's picture in edit mode. The file goes to
 * the host's `uploadOptionImage` as soon as it is picked; the option changes
 * through `onChange` like any other edit, so it saves with the question.
 */
export function OptionImageControls({
  option,
  letter,
  onChange,
}: {
  option: EditableOption;
  letter: string;
  onChange: (option: EditableOption) => void;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const upload = editor?.uploadOptionImage;
  if (!upload) return null;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setFailed(null);
    try {
      const image = await upload(file);
      onChange({ ...option, image_key: image.image_key, image_url: image.url });
    } catch (error) {
      setFailed(error instanceof Error ? error.message : t("exercise.edit.imageFailed", "The picture couldn’t be uploaded."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <span className="inline-flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => void pick(event.target.files?.[0])}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={busy}
        aria-label={
          option.image_url
            ? t("exercise.edit.replaceImage", "Replace option {letter}'s picture", { letter })
            : t("exercise.edit.addImage", "Add a picture to option {letter}", { letter })
        }
        onClick={() => input.current?.click()}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
      </Button>
      {option.image_url ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("exercise.edit.removeImage", "Remove option {letter}'s picture", { letter })}
          onClick={() => onChange({ id: option.id, label: option.label })}
        >
          <X className="size-4" />
        </Button>
      ) : null}
      {failed ? <span className="text-xs font-bold text-error">{failed}</span> : null}
    </span>
  );
}

/** How each auto-marked type's answer is set on its own renderer. */
const ANSWER_HOW: Partial<Record<QuestionType, [string, string]>> = {
  mcq: ["exercise.edit.howChoice", "click the correct option"],
  "reading-full-test": ["exercise.edit.howChoice", "click the correct option"],
  "gap-filling": ["exercise.edit.howBlank", "type it in the answer box"],
  rewriting: ["exercise.edit.howBlank", "type it in the answer box"],
  "short-answer": ["exercise.edit.howBlank", "type it in the answer box"],
  "true-false-not-given": ["exercise.edit.howVerdict", "click the right verdict"],
  "error-correction": ["exercise.edit.howError", "click the wrong word, then type its correction"],
};

/**
 * In edit mode, a tag on a question that has no answer key yet, saying how to
 * set one. Nothing for a question with a key, a human-marked type, or outside
 * edit mode.
 */
export function NoAnswerHint({ node, keyed }: { node: ExerciseNode; keyed: boolean }) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const how = ANSWER_HOW[node.type];
  if (!editor || keyed || !how) return null;
  return (
    <p className="mb-3 inline-flex rounded-full bg-butter-bg px-3 py-1 text-xs font-bold text-ink-700">
      {t("exercise.edit.noAnswer", "No answer yet")}
      {": "}
      {t(how[0], how[1])}
    </p>
  );
}

// The type, skill and marks controls share one look: the field style of the
// type's searchable list (height, border, text size and weight), so the three
// read as one stack of the same kind of control.
const META_FIELD = cn(
  fieldHeight,
  "flex w-full min-w-0 items-center rounded-md border border-input bg-background px-3 text-base font-normal text-foreground shadow-xs md:text-sm",
);

/**
 * A question's type, skill and marks where its card prints them, editable in
 * edit mode: the type is a searchable list with a line on each (only while the
 * host allows a retype, else the same field read-only), the skill a select, the
 * marks a number. All three use one field style.
 */
export function QuestionMetaControls({
  node,
  stacked = false,
  wide = false,
}: {
  node: ExerciseNode;
  stacked?: boolean;
  /** Fields at the full width of a dialog. */
  wide?: boolean;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  if (!editor) return null;
  const meta = editor.questionMeta?.(node) ?? { points: node.points ?? null };
  const typeId = `question-type-${node.id}`;
  const width = wide ? "w-full" : stacked ? "w-44" : "w-52";
  return (
    // Stacked in a menu, so the three take one narrow column.
    <span className={cn("inline-flex gap-1.5", stacked ? "flex-col items-stretch" : "flex-wrap items-center")}>
      {meta.retype ? (
        <SearchableSelect
          id={typeId}
          value={node.type}
          className={width}
          options={questionTypeSchema.options.map((type) => ({
            value: type,
            label: valueLabel(t, QUESTION_TYPE_LABELS[type]),
            description: valueLabel(t, QUESTION_TYPE_DESCRIPTIONS[type]),
          }))}
          onValueChange={(next) => (next && next !== node.type ? meta.retype?.(next as QuestionType) : undefined)}
        />
      ) : (
        <span
          className={cn(META_FIELD, width, "cursor-default bg-muted/50")}
          title={t("exercise.edit.typeFixed", "A saved question keeps its type. Add a new question for another type.")}
        >
          <span className="truncate">{valueLabel(t, QUESTION_TYPE_LABELS[node.type])}</span>
        </span>
      )}
      <Select
        value={node.skillTag}
        onValueChange={(value) => editor.onNodeChange(node.id, { ...node, skillTag: value as SkillTag })}
      >
        {/* The suite's select, in the meta fields' style so the three line up. */}
        <SelectTrigger
          aria-label={t("exercise.edit.skill", "Skill")}
          className={cn(META_FIELD, width, "justify-between border-input font-normal")}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {skillTagSchema.options.map((skill) => (
            <SelectItem key={skill} value={skill}>
              {valueLabel(t, SKILL_LABELS[skill])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label
        className={cn(
          META_FIELD,
          width,
          "gap-1 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring",
          !meta.onPointsChange && "bg-muted/50",
        )}
      >
        <MarksInput
          points={meta.points ?? 0}
          onChange={meta.onPointsChange}
          aria-label={t("exercise.edit.marks", "Marks")}
        />
        <span className="text-muted-foreground">{t("exercise.edit.points", "pts")}</span>
      </label>
    </span>
  );
}

/**
 * A question's marks as a number box that keeps what is typed. The text is its
 * own state, so an empty box or a half-typed "1." stays as typed; a value that
 * parses (0 or more) is passed up as it is typed, and leaving an empty or
 * invalid box puts the current marks back. Follows `points` when the host
 * changes them from outside.
 */
function MarksInput({
  points,
  onChange,
  "aria-label": ariaLabel,
}: {
  points: number;
  onChange?: (points: number) => void;
  "aria-label": string;
}) {
  const [text, setText] = useState(String(points));
  // A change from outside (another question, a discard) replaces the text; the
  // box's own edits already match, so a typed "1.50" is not rewritten to "1.5".
  useEffect(() => {
    setText((current) => (Number.parseFloat(current) === points ? current : String(points)));
  }, [points]);
  const parse = (raw: string): number | null => {
    const value = Number.parseFloat(raw);
    return raw.trim() !== "" && Number.isFinite(value) && value >= 0 ? value : null;
  };
  return (
    <input
      type="number"
      min={0}
      step={0.25}
      inputMode="decimal"
      aria-label={ariaLabel}
      value={text}
      disabled={!onChange}
      onChange={(event) => {
        setText(event.target.value);
        const value = parse(event.target.value);
        if (value !== null && value !== points) onChange?.(value);
      }}
      onBlur={() => {
        if (parse(text) === null) setText(String(points));
      }}
      className="w-0 min-w-0 flex-1 bg-transparent outline-none disabled:cursor-default"
    />
  );
}

/**
 * A question's settings in a dialog over the page: type, skill and marks, the
 * host's tools (more settings, keep or discard) and any action the caller adds.
 * A dialog rather than a menu hanging off the number, so a faded (discarded)
 * card or a clipping container never touches it.
 */
export function QuestionMenu({
  node,
  number,
  onClose,
  extra,
  tools = true,
}: {
  node: ExerciseNode;
  /** The question's number, for the dialog's title. */
  number?: number;
  onClose: () => void;
  extra?: ReactNode;
  /** False where the host's tools already sit beside the opener. */
  tools?: boolean;
  /** Kept for callers; the dialog is centred. */
  align?: "start" | "end";
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  if (!editor) return null;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {number !== undefined
              ? t("exercise.edit.questionSettings", "Question {n} settings", { n: number })
              : t("exercise.edit.metaOpen", "Type, skill and marks")}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          <QuestionMetaControls node={node} stacked wide />
          {tools ? <div className="flex flex-wrap items-center gap-2">{editor.questionTools?.(node)}</div> : null}
          {extra}
          {/* `min-w-0`: the dialog is a grid, whose track would otherwise grow to a field's longest line. */}
          {editor.questionDetails ? <div className="min-w-0 space-y-5 border-t pt-4">{editor.questionDetails(node)}</div> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A question's type, skill and marks on its card in edit mode, as one line of
 * text that opens them in a `QuestionMenu`. The fields stay out of the way
 * until wanted, so the card is as tall as its question.
 */
export function QuestionMetaSummary({ node }: { node: ExerciseNode }) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const [open, setOpen] = useState(false);
  if (!editor) return null;
  const points = editor.questionMeta?.(node).points ?? node.points ?? 0;
  return (
    <span className="relative inline-flex min-w-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("exercise.edit.metaOpen", "Type, skill and marks")}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          fieldHeight,
          "inline-flex min-w-0 items-center gap-1.5 rounded-full border border-input bg-background px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-ink-300 hover:text-foreground",
        )}
      >
        <span className="truncate">
          {valueLabel(t, QUESTION_TYPE_LABELS[node.type])}
          {" · "}
          {valueLabel(t, SKILL_LABELS[node.skillTag])}
          {" · "}
          {points === 1
            ? t("exercise.renderer.pointOne", "1 point")
            : t("exercise.renderer.pointOther", "{n} points", { n: points })}
        </span>
        <ChevronDown className="size-3.5 shrink-0" />
      </button>
      {open ? <QuestionMenu node={node} tools={false} align="end" onClose={() => setOpen(false)} /> : null}
    </span>
  );
}

/** What a question marker's button does to move its question; see `QuestionMarker`. */
export type MarkerMove = Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onDragStart" | "onDragEnd" | "onKeyDown" | "onClick">;

// The one numbered chip every question shows, in a row, a card or a line of a
// passage. `leading-none`: inside a passage the line height is 32px, and an
// inherited one pushes the number below the chip's middle.
const NUMBER_CHIP =
  "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-xl bg-muted px-1.5 align-middle text-xs leading-none font-extrabold text-ink-700";

/** A question's number as students see it: the grey chip rows, cards, blanks and gaps all share. */
export function QuestionNumber({ number, className }: { number: number; className?: string }) {
  return <span className={cn(NUMBER_CHIP, className)}>{number}</span>;
}

/** A card's question number, for the `Frame` that draws its marker. */
const QuestionNumberContext = createContext<number | undefined>(undefined);

/** Give the question card below its number, which its marker shows. */
export function QuestionNumberProvider({ number, children }: { number: number; children: ReactNode }) {
  return <QuestionNumberContext.Provider value={number}>{children}</QuestionNumberContext.Provider>;
}

/** The number given by `QuestionNumberProvider`, if any. */
export function useQuestionNumber(): number | undefined {
  return useContext(QuestionNumberContext);
}

/**
 * A question's number, and in edit mode the one button that holds all its
 * settings: a press opens its type, skill and marks with the host's tools
 * (discard, more settings) and any `extra`. A movable question shows a grip
 * and drags (`move`, or the section's `MarkerReorderProvider`); any other
 * shows a pencil. `active` marks the question the page is waiting on.
 */
export function QuestionMarker({
  node,
  number,
  move,
  active = false,
  extra,
  className,
}: {
  node: ExerciseNode;
  number?: number;
  move?: MarkerMove;
  active?: boolean;
  extra?: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const reorder = useContext(MarkerReorderContext);
  const [open, setOpen] = useState(false);
  if (!editor) return number === undefined ? null : <QuestionNumber number={number} className={className} />;
  const drag = move ?? reorder?.move(node.id);
  const discarded = Boolean(editor.questionMeta?.(node).discarded);
  const Icon = drag ? GripVertical : Pencil;
  const close = () => setOpen(false);
  const n = number ?? "";
  return (
    <span className={cn("relative inline-flex shrink-0 align-middle", className)}>
      <button
        type="button"
        draggable={Boolean(drag?.onDragStart)}
        onDragStart={drag?.onDragStart}
        onDragEnd={drag?.onDragEnd}
        onKeyDown={drag?.onKeyDown}
        onClick={(event) => {
          drag?.onClick?.(event);
          setOpen((current) => !current);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          drag
            ? t("exercise.edit.markerMove", "Question {n}: drag to move, press for its settings", { n })
            : t("exercise.edit.questionSettings", "Question {n} settings", { n })
        }
        className={cn(
          NUMBER_CHIP,
          touchHitArea,
          "relative transition-colors",
          drag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
          active ? "bg-ink-700 text-white" : "hover:bg-ink-300/60",
          open && "ring-2 ring-ink-300 ring-offset-1 ring-offset-background",
        )}
      >
        <Icon className="size-3 shrink-0 opacity-60" aria-hidden />
        <span className={cn(discarded && "line-through")}>{number}</span>
      </button>
      {open ? (
        <QuestionMenu node={node} number={number} onClose={close} extra={typeof extra === "function" ? extra(close) : extra} />
      ) : null}
    </span>
  );
}

/** A section's drag-to-reorder for its question markers; see `useMarkerReorder`. */
export interface MarkerReorder {
  /** The drag props for a question's marker, or undefined when it can't move. */
  move: (nodeId: string) => MarkerMove | undefined;
  /** The props that make a question's row or card a place to drop on. */
  target: (nodeId: string) => HTMLAttributes<HTMLElement>;
  /** The question a marker is being dragged over. */
  over: string | null;
}

const MarkerReorderContext = createContext<MarkerReorder | null>(null);

/** Let the question markers below drag their questions into a new order. */
export function MarkerReorderProvider({ reorder, children }: { reorder: MarkerReorder | null; children: ReactNode }) {
  return <MarkerReorderContext.Provider value={reorder}>{children}</MarkerReorderContext.Provider>;
}

/** The section's reorder, for a row or card to take drops; null where nothing moves. */
export function useMarkerReorderTarget(): MarkerReorder | null {
  return useContext(MarkerReorderContext);
}

/**
 * Drag-to-reorder for one section's questions, by their markers: drop a
 * marker on another question to take its place, or press Up/Down on it. The
 * new order goes to the editor's `onQuestionsReorder`. Null outside edit mode,
 * without that callback, or with one question.
 */
export function useMarkerReorder(ids: string[], collectionKey: string | null): MarkerReorder | null {
  const editor = useExerciseEditor();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const onReorder = editor?.onQuestionsReorder;
  if (!onReorder || ids.length < 2) return null;
  const place = (id: string, to: number) => {
    const from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    const next = ids.filter((other) => other !== id);
    next.splice(to, 0, id);
    onReorder(collectionKey, next);
  };
  const end = () => {
    setDragging(null);
    setOver(null);
  };
  return {
    over,
    move: (nodeId) => ({
      onDragStart: (event) => {
        event.dataTransfer.setData("text/plain", nodeId);
        event.dataTransfer.effectAllowed = "move";
        setDragging(nodeId);
      },
      onDragEnd: end,
      onKeyDown: (event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        place(nodeId, ids.indexOf(nodeId) + (event.key === "ArrowUp" ? -1 : 1));
      },
    }),
    target: (nodeId) => ({
      onDragOver: (event) => {
        if (!dragging) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (over !== nodeId) setOver(nodeId);
      },
      onDrop: (event) => {
        if (!dragging) return;
        event.preventDefault();
        place(dragging, ids.indexOf(nodeId));
        end();
      },
    }),
  };
}

/**
 * A question's settings as a gear at the end of its line (a card's top
 * right, a row's last control): opens the same dialog as its marker.
 */
export function QuestionSettingsButton({
  node,
  number,
  extra,
  className,
}: {
  node: ExerciseNode;
  number?: number;
  extra?: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const [open, setOpen] = useState(false);
  if (!editor) return null;
  const close = () => setOpen(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("shrink-0 text-muted-foreground", className)}
        aria-label={t("exercise.edit.questionSettings", "Question {n} settings", { n: number ?? "" })}
        onClick={() => setOpen(true)}
      >
        <Settings2 className="size-4" />
      </Button>
      {open ? (
        <QuestionMenu node={node} number={number} onClose={close} extra={typeof extra === "function" ? extra(close) : extra} />
      ) : null}
    </>
  );
}
