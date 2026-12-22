import { Plus, X } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { Input } from "../../components/ui/input";
import { useI18n } from "../../context/I18nContext";
import { cn } from "../../lib/utils";
import type { ExerciseNode } from "../lib/exercises";
import { EXAM_FIELD_PROPS } from "../lib/exam-field";
import { DELETE_FIX, rowsMatchWords } from "../lib/error-correction";

import { useNodeEdit } from "./exercise-edit";

type TypedNode = Extract<
  ExerciseNode,
  { type: "gap-filling" | "rewriting" | "short-answer" | "error-correction" }
>;

/**
 * A typed answer box that, in the editor, holds every accepted answer. Closed it
 * is the box (the first answer) with a "+N" chip for the rest; focused it grows
 * a line per further answer, each with a remove, and an add under them. `float`
 * opens the lines as a panel over the text, for a box inside a sentence.
 * Outside the editor it is just the box.
 */
export function AnswerStack({
  node,
  float = false,
  className,
  children,
}: {
  node: TypedNode;
  float?: boolean;
  className?: string;
  /** The box itself: it shows and writes the first accepted answer. */
  children: ReactNode;
}) {
  const { t } = useI18n();
  const edit = useNodeEdit(node);
  const [open, setOpen] = useState(false);
  // The line to focus once it renders: a newly added one.
  const [focusAt, setFocusAt] = useState<number | null>(null);
  // An error correction's "" is the delete sign, so its lines are kept here,
  // blanks in place, and only typed words reach the key.
  const [localLines, setLocalLines] = useState<string[]>([]);
  if (!edit) return <>{children}</>;

  const deletion = node.type === "error-correction";
  const accepted = node.content.accepted_answers ?? [];
  // A "" among the further answers is a delete the box doesn't show; it is kept.
  const hiddenDelete = deletion && accepted.slice(1).includes(DELETE_FIX);
  const words = accepted.slice(1).filter((answer) => answer.trim());
  const extras = deletion
    ? rowsMatchWords(localLines, words)
      ? localLines
      : words
    : accepted.slice(1);
  const write = (next: string[]) => edit({ accepted_answers: next.length ? next : undefined });
  // Writes the lines under the box; an error correction keeps "" and its blank lines.
  const writeExtras = (next: string[]) => {
    if (!deletion) {
      write([accepted[0] ?? "", ...next]);
      return;
    }
    setLocalLines(next);
    const typed = next.filter((answer) => answer.trim());
    write([...accepted.slice(0, 1), ...(hiddenDelete ? [DELETE_FIX] : []), ...typed]);
  };
  const add = () => {
    if (deletion) setLocalLines([...extras, ""]);
    else write([accepted[0] ?? "", ...extras, ""]);
    setFocusAt(extras.length);
  };
  // A further answer needs a first one: typed into first, it would jump to the box.
  const canAdd = !deletion || accepted.length > 0;
  const close = () => {
    setOpen(false);
    setFocusAt(null);
    setLocalLines([]);
    // Blank lines go when it closes; the first answer stays as typed.
    if (!deletion && extras.some((answer) => !answer.trim())) {
      write([accepted[0] ?? "", ...extras.filter((answer) => answer.trim())]);
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      (document.activeElement as HTMLElement | null)?.blur();
    }
  };
  // A press on the stack's buttons keeps the focus where it is, so the stack stays open (Safari never focuses a button).
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

  const lines = (
    <span
      className={cn(
        "flex flex-col gap-1.5",
        float
          ? "absolute left-0 top-full z-30 mt-1 w-max min-w-full max-w-xs rounded-xl border bg-card p-2 shadow-lg"
          : "mt-1.5",
      )}
    >
      {extras.map((answer, index) => (
        <span key={index} className="flex items-center gap-1.5">
          <Input
            {...EXAM_FIELD_PROPS}
            autoFocus={focusAt === index}
            value={answer}
            placeholder={t("exercise.edit.otherAnswer", "Another accepted answer")}
            aria-label={t("exercise.edit.otherAnswerNo", "Accepted answer {n}", { n: index + 2 })}
            onChange={(event) => writeExtras(extras.map((a, i) => (i === index ? event.target.value : a)))}
            onKeyDown={(event) => {
              if (event.key === "Enter" && index === extras.length - 1) {
                event.preventDefault();
                add();
              }
            }}
            className="min-w-0 flex-1 font-bold"
          />
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => writeExtras(extras.filter((_, i) => i !== index))}
            aria-label={t("exercise.edit.removeAnswer", "Remove this answer")}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </span>
      ))}
      {canAdd ? (
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={add}
        className="inline-flex items-center gap-1.5 self-start rounded-lg px-2 py-1 text-xs font-extrabold text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Plus className="size-3.5" />
        {t("exercise.edit.addAnotherAnswer", "Add Another")}
      </button>
      ) : null}
    </span>
  );

  return (
    <span
      className={cn("relative", float ? "inline-flex items-center align-middle" : "flex flex-col", className)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
      }}
      onKeyDown={onKeyDown}
    >
      <span className="relative flex items-center">
        {children}
        {!open && extras.length ? (
          <span
            aria-label={t("exercise.edit.moreAnswers", "{n} more accepted answers", { n: extras.length })}
            className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-muted px-1.5 text-[11px] font-extrabold text-muted-foreground"
          >
            +{extras.length}
          </span>
        ) : null}
      </span>
      {open ? lines : null}
    </span>
  );
}
