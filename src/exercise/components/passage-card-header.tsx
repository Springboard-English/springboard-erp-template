import { PASSAGE_TITLE } from "../lib/type-scale";
import { cn } from "../../lib/utils";
import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";

import { useI18n } from "../../context/I18nContext";
import { EditableText, useExerciseEditor } from "./exercise-edit";

/** Which collection a passage belongs to, for the editor's label and title edits. */
export interface PassageOwner {
  level: "part" | "section";
  /** The part's or section's key. */
  key: string;
}

/**
 * The title bar of a shared passage's card: the book icon and the passage's
 * title (or "Passage") on the left, the card's own controls, such as "Edit
 * passage", on the right. The side-by-side reading passage and a gapped text's
 * passage both use it, so every shared passage reads as the same card. In the
 * editor, given its `owner`, it says whether the passage is the part's or the
 * section's, and its title is typed into in place.
 */
export function PassageCardHeader({
  title,
  owner,
  children,
}: {
  title?: string | null;
  owner?: PassageOwner;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const editor = useExerciseEditor();
  const label = owner?.level === "part"
    ? t("exercise.edit.partPassage", "Part passage")
    : t("exercise.edit.sectionPassage", "Section passage");
  const onTitleChange =
    editor?.onPassageTitleChange && owner
      // Raw, as typed: trimming per keystroke would eat a space between words.
      ? (next: string) => editor.onPassageTitleChange?.(owner.key, next)
      : null;
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 rounded-t-[inherit] border-b bg-muted/30 px-4 py-2.5">
      <p className={cn("flex min-w-0 items-center gap-2 text-foreground", PASSAGE_TITLE)}>
        <BookOpen className="size-4 shrink-0" />
        {editor && owner ? (
          // Teachers see which passage this is: a part's sits over all its
          // sections, a section's belongs to its questions alone.
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-extrabold text-ink-700">
              {label}
            </span>
            {onTitleChange || title?.trim() ? (
              <span className="min-w-0 truncate">
                <EditableText
                  value={title ?? ""}
                  placeholder={t("exercise.edit.passageTitlePlaceholder", "Add a title")}
                  label={t("exercise.edit.passageTitle", "Passage title")}
                  onChange={onTitleChange}
                />
              </span>
            ) : null}
          </span>
        ) : (
          <span className="truncate">{title?.trim() || t("exercise.renderer.passage", "Passage")}</span>
        )}
      </p>
      {children ? <div className="flex shrink-0 items-center gap-1">{children}</div> : null}
    </div>
  );
}
