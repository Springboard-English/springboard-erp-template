import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Settings2 } from "lucide-react";

import { Button } from "../../components/ui/button";

import { EditableText } from "../components/exercise-edit";
import { collectionHeading } from "../components/collection-context";
import type { CollectionStub } from "./api";
import { useStableI18n } from "./i18n";
import { cn } from "../../lib/utils";
import { useCloseOnOutsidePress } from "../lib/use-close-on-outside-press";
import { useDismissOnActivity } from "../lib/use-dismiss-on-activity";
import { useKeepInView } from "../lib/use-keep-in-view";

// The part/section heading in the runner's top bar: two fixed columns, the part
// on the left and the section on the right, each cut to one line. A section
// with text takes the right column and the part shrinks to its title; with no
// section, the part's column also starts its instruction and the right stays
// empty. On a phone the columns stack as two short lines.
//
// The whole bar is a button that opens both instructions in full. With
// `announce`, they open by themselves once each time the part or section
// changes, and close on the student's next scroll, key, press or answer.
//
// In the question editor (`edit`), the panel is where the part's title and
// instruction and the section's instruction are edited, typed in place. It
// closes on a press outside it or Escape; a press in a list or dialog the panel
// opened is not outside it (`useCloseOnOutsidePress`).
/** How the editor changes a part's or section's heading text. */
export interface HeadingEdit {
  onChange: (collectionKey: string, patch: { title?: string; instruction?: string }) => void;
  /** The host's further settings for the section (task, word bank). */
  extra?: ReactNode;
  /** Opens a part's or section's settings (its gear in the panel). */
  onConfigure?: (stub: CollectionStub) => void;
}

/** A press in an open dialog or alert dialog, which portal to the body. */
const keepDialogs = (target: Element | null) => Boolean(target?.closest?.('[role="dialog"], [role="alertdialog"]'));

/** The runner's part/section heading, which opens the full instructions. */
export function RunnerHeading({
  stub,
  edit,
  compact = false,
  announce = false,
}: {
  stub: CollectionStub | null | undefined;
  edit?: HeadingEdit;
  /** A one-line chip at the left of the bar (the import, whose centre holds its steps). */
  compact?: boolean;
  /** Open the instructions by themselves whenever the part or section changes (the student's runner). */
  announce?: boolean;
}) {
  const { t } = useStableI18n();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { part, partInstruction, section } = collectionHeading(stub, t);
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // A dialog the panel opened (the host's settings) may render outside its tree.
  const onPointerDownCapture = useCloseOnOutsidePress(open && Boolean(edit), close, keepDialogs);
  // A student's popup goes at the first sign they have moved on.
  useDismissOnActivity(open && !edit, close, rootRef);
  // Centred on an off-centre heading, the panel can pass the screen's edge on a
  // narrow laptop; this pulls it back in and keeps it below the bar.
  useKeepInView(open, panelRef, barRef);

  const partObj = stub?.kind === "part" ? stub : stub?.parent;
  const sectionObj = stub?.kind === "section" ? stub : null;
  const sectionInstruction = sectionObj?.instruction?.trim() || null;
  const sectionTitle = sectionObj?.title?.trim() || null;

  // There's more to show than the one-line columns when either instruction
  // exists; in the editor the panel always opens, since it is where they are edited.
  const hasMore = Boolean(partInstruction || section || (edit && (partObj || sectionObj)));

  // On each new part or section (the first page included) a student's popup
  // opens if `announce` and there is an instruction to show, and closes if not.
  const headingKey = `${partObj?.appsheet_key ?? ""}/${sectionObj?.appsheet_key ?? ""}`;
  const seenKey = useRef<string | null>(null);
  const shouldAnnounce = announce && Boolean(partInstruction || sectionInstruction);
  useEffect(() => {
    if (edit || seenKey.current === headingKey) return;
    seenKey.current = headingKey;
    setOpen(shouldAnnounce);
  }, [edit, shouldAnnounce, headingKey]);

  if (!part && !section && !edit) return null;

  return (
    <div
      ref={rootRef}
      onPointerDownCapture={onPointerDownCapture}
      className={cn("relative flex max-w-full", compact ? "min-w-0" : "mx-auto w-full max-w-[44rem] justify-center")}
    >
      <button
        ref={barRef}
        type="button"
        onClick={() => hasMore && setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex min-w-0 items-center gap-1.5 max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
          compact ? "h-9 max-w-[22rem] rounded-full border bg-muted/60 px-3 hover:bg-muted" : "w-full",
          hasMore ? "cursor-pointer" : "cursor-default",
        )}
      >
        {compact ? (
          // One line: the part, then the section's instruction, cut to the chip.
          <span className="flex min-w-0 items-baseline gap-1.5">
            {part ? <span className="shrink-0 text-xs font-extrabold text-rose-700">{part}</span> : null}
            {section ? <span className="truncate text-xs font-semibold text-muted-foreground">{section}</span> : null}
          </span>
        ) : (
          <HeadingColumns part={part} partInstruction={partInstruction} section={section} sectionTitle={sectionInstruction ? sectionTitle : null} />
        )}
        {hasMore ? (
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        ) : null}
      </button>

      {open ? (
        <div
          ref={panelRef}
          role={edit ? undefined : "region"}
          aria-live={edit ? undefined : "polite"}
          aria-label={edit ? undefined : t("exercise.live.runnerHeading.instructions", "Instructions")}
          // On a phone the heading sits left of centre, so a panel centred on it
          // would run off the screen: there it is a sheet pinned to both edges.
          // A compact chip sits at the bar's left, so its panel opens from there.
          className={cn(
            "absolute top-full z-30 mt-3 max-h-[70dvh] w-[min(92vw,44rem)] overflow-y-auto rounded-2xl border bg-card p-5 text-left shadow-xl max-md:fixed max-md:inset-x-3 max-md:top-20 max-md:mt-0 max-md:w-auto max-md:translate-x-0",
            compact ? "left-0" : "left-1/2 -translate-x-1/2",
          )}
        >
          {edit ? (
            <div className="space-y-3">
              {/* One block for the part, one for the section, each with its
                  settings gear at its top left. */}
              {partObj ? (
                <div className="space-y-1">
                  <BlockHead
                    label={t("exercise.live.runnerHeading.part", "Part")}
                    onConfigure={edit.onConfigure ? () => edit.onConfigure?.(partObj) : undefined}
                  />
                  <p className="text-[11px] font-extrabold text-rose-700">
                    <EditableText
                      value={partObj.title ?? ""}
                      label={t("exercise.live.runnerHeading.partTitle", "Part title")}
                      onChange={(title) => edit.onChange(partObj.appsheet_key, { title })}
                    />
                  </p>
                  <p className="text-sm font-semibold leading-6 text-muted-foreground">
                    <EditableText
                      value={partObj.instruction ?? ""}
                      label={t("exercise.live.runnerHeading.partInstruction", "Part instruction")}
                      onChange={(instruction) => edit.onChange(partObj.appsheet_key, { instruction })}
                    />
                  </p>
                </div>
              ) : null}
              {sectionObj ? (
                <div className={cn("space-y-1", partObj && "border-t pt-3")}>
                  <BlockHead
                    label={t("exercise.live.runnerHeading.section", "Section")}
                    onConfigure={edit.onConfigure ? () => edit.onConfigure?.(sectionObj) : undefined}
                  />
                  <p className="text-[11px] font-extrabold text-foreground">
                    <EditableText
                      value={sectionObj.title ?? ""}
                      placeholder={t("exercise.live.runnerHeading.sectionTitlePlaceholder", "Section title (optional)")}
                      label={t("exercise.live.runnerHeading.sectionTitle", "Section title")}
                      onChange={(title) => edit.onChange(sectionObj.appsheet_key, { title })}
                    />
                  </p>
                  <p className="text-sm font-bold leading-6 text-foreground">
                    <EditableText
                      value={sectionObj.instruction ?? ""}
                      label={t("exercise.live.runnerHeading.sectionInstruction", "Section instruction")}
                      onChange={(instruction) => edit.onChange(sectionObj.appsheet_key, { instruction })}
                    />
                  </p>
                </div>
              ) : null}
              {edit.extra ? <div className="border-t pt-3">{edit.extra}</div> : null}
            </div>
          ) : (
            <>
              {/* The part first, then the section, each in full. */}
              {part ? <p className="text-[11px] font-extrabold text-rose-700">{part}</p> : null}
              {partInstruction ? (
                <p className="mt-1 whitespace-pre-line text-sm font-semibold leading-6 text-muted-foreground">{partInstruction}</p>
              ) : null}
              {section ? (
                <div className={cn((part || partInstruction) && "mt-3 border-t pt-3")}>
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
                    {sectionInstruction && sectionTitle ? sectionTitle : t("exercise.live.runnerHeading.section", "Section")}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm font-bold leading-6 text-foreground">{section}</p>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The bar's two fixed columns. Left: the part, its title alone beside a
 * section, or its title over the start of its instruction without one. Right:
 * the section's line under a small caption, or nothing. A phone stacks them as
 * two single lines.
 */
function HeadingColumns({
  part,
  partInstruction,
  section,
  sectionTitle,
}: {
  part: string | null;
  partInstruction: string | null;
  section: string | null;
  /** The section's own title, captioning its instruction; null shows "Section". */
  sectionTitle: string | null;
}) {
  const { t } = useStableI18n();
  const partLine = section ? null : partInstruction;
  return (
    <span className="grid min-w-0 flex-1 grid-cols-2 items-center text-left max-md:grid-cols-1" data-testid="runner-heading-columns">
      <span className="min-w-0 pr-3 max-md:pr-0" data-column="part">
        {part ? (
          <>
            {/* Desktop: the title over the instruction's start (or the title alone, right-aligned to the section). */}
            <span className={cn("block truncate text-[11px] font-extrabold text-rose-700 max-md:hidden", !partLine && "text-right")}>{part}</span>
            {partLine ? <span className="block truncate text-xs font-semibold text-muted-foreground max-md:hidden">{partLine}</span> : null}
            {/* Phone: one line, the title then the instruction's start. */}
            <span className="hidden truncate text-[11px] font-extrabold text-rose-700 max-md:block">
              {part}
              {partLine ? <span className="ml-1.5 text-xs font-semibold text-muted-foreground">{partLine}</span> : null}
            </span>
          </>
        ) : null}
      </span>
      <span className="min-w-0 border-l pl-3 max-md:border-l-0 max-md:pl-0" data-column="section">
        {section ? (
          <>
            <span className="block truncate text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground max-md:hidden">
              {sectionTitle ?? t("exercise.live.runnerHeading.section", "Section")}
            </span>
            <span className="block truncate text-xs font-semibold text-foreground/80">{section}</span>
          </>
        ) : null}
      </span>
    </span>
  );
}

/** A block's caption in the editing panel, with its settings gear at the left. */
function BlockHead({ label, onConfigure }: { label: string; onConfigure?: () => void }) {
  const { t } = useStableI18n();
  return (
    <div className="flex items-center gap-1.5">
      {onConfigure ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-ml-2 size-8 text-muted-foreground"
          aria-label={t("exercise.live.runnerHeading.settings", "{name} settings", { name: label })}
          onClick={onConfigure}
        >
          <Settings2 className="size-4" />
        </Button>
      ) : null}
      <p className="text-xs font-bold text-muted-foreground">{label}</p>
    </div>
  );
}
