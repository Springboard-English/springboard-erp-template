import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CornerDownRight, GripVertical, LayoutGrid, PanelLeftClose, Settings2, Trash2 } from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { Button } from "../../components/ui/button";
import { useI18n } from "../../context/I18nContext";
import useIsMobile from "../../hooks/useIsMobile";
import { buttonTarget } from "../../lib/touchTarget";
import { cn } from "../../lib/utils";
import type { ExerciseAnswer, SpringboardTest } from "../lib/exercises";
import { unansweredNodeIds } from "../lib/grading";
import { useExerciseTourAnchor } from "../lib/tour-anchors";
import {
  collectionDrop,
  moveSection,
  navGroups,
  navPartBlocks,
  navPartUnits,
  partDragId,
  sectionDragId,
  type CollectionMove,
  type NavGroup,
  type NavPartUnit,
} from "../lib/question-nav-groups";
import type { CollectionStub } from "../types";
import { collectionHeading } from "../components/collection-context";

/**
 * What a filled chip means. `answers` (the default): a student's answer, with
 * the legend Current / Answered / Blank. `keys`: the editor's answer key, read
 * from the same `answers` map (pass `answerFromKey` per node), with the legend
 * Current / Key set / No key.
 */
export type QuestionNavStates = "answers" | "keys";

/** The list itself, shared by the docked column, the side panel and the phone sheet. */
export interface QuestionNavPanelProps {
  test: SpringboardTest;
  answers: Record<string, ExerciseAnswer>;
  currentIndex: number;
  onJump: (index: number) => void;
  /** Each question's part/section, so the numbers sit under their headings. */
  collectionByNode?: Map<string, CollectionStub | null>;
  /** Controls at the foot of the panel (the editor's new question, section and part). */
  actions?: ReactNode;
  states?: QuestionNavStates;
  /**
   * Turns on drag (and Space + arrow keys) to reorder questions inside their
   * run. Called with the run's collection key (`null` outside any part or
   * section) and the run's node ids in their new order.
   */
  onReorder?: (collectionKey: string | null, orderedNodeIds: string[]) => void;
  /**
   * With `onReorder`, also lets parts be dragged into a new order and a
   * section into another part. Section and part drags then call this instead
   * of `onReorder`; the host moves the collection and passes the new paper.
   */
  onMoveCollection?: (move: CollectionMove) => void;
  /**
   * With `onMoveCollection`, a Remove on each part and section heading in
   * the movable list; the host confirms and takes it off.
   */
  onRemoveCollection?: (collectionKey: string, kind: "part" | "section") => void;
  /** With `onMoveCollection`, a settings gear on each part and section heading. */
  onConfigureCollection?: (collectionKey: string) => void;
  /** Shows a Hide button in the docked column's header. */
  onHide?: () => void;
  /** A column in the layout from `md` up (hidden below it) instead of overlay content. */
  docked?: boolean;
  /** Leaves out the "Questions" heading, for a host that titles its own dialog. */
  untitled?: boolean;
}

interface NavChipProps {
  number: number;
  title: string;
  isCurrent: boolean;
  isDone: boolean;
  states: QuestionNavStates;
  onClick: () => void;
}

/** One question's number in the list, coloured by its state; `drag` makes it a sortable item. */
function NavChip({
  number,
  title,
  isCurrent,
  isDone,
  states,
  onClick,
  drag,
}: NavChipProps & { drag?: ReturnType<typeof useSortable> }) {
  return (
    <button
      ref={drag?.setNodeRef}
      type="button"
      onClick={onClick}
      title={title}
      aria-current={isCurrent ? "true" : undefined}
      style={drag ? { transform: CSS.Transform.toString(drag.transform), transition: drag.transition } : undefined}
      {...(drag ? { ...drag.attributes, ...drag.listeners } : {})}
      className={cn(
        "grid aspect-square place-items-center rounded-xl text-sm font-extrabold transition-all duration-150 ease-bounce hover:-translate-y-0.5",
        drag && "cursor-grab touch-manipulation active:cursor-grabbing",
        drag?.isDragging && "relative z-10 shadow-lg",
        isCurrent
          ? "bg-rose-600 text-white shadow-md ring-2 ring-rose-300"
          : isDone
            // Half-strength `mint-300`: `mint-100` does not exist, so a hover on
            // it would do nothing, and the full rung crowds the `mint-700` number.
            ? "bg-mint-bg text-mint-700 hover:bg-mint-300/50"
            : states === "keys"
              // A question with no key can't be marked: a warning, not just empty.
              ? "border-2 border-dashed border-butter-700/50 bg-butter-bg/40 text-butter-700 hover:border-butter-700"
              : "border-2 border-dashed border-border bg-background text-muted-foreground hover:border-rose-200",
      )}
    >
      {number}
    </button>
  );
}

/** A `NavChip` that drags inside its run's sortable context. */
function SortableNavChip({ id, ...props }: NavChipProps & { id: string }) {
  const drag = useSortable({ id });
  return <NavChip {...props} drag={drag} />;
}

/** One part/section run of chips, in its own sortable context so a drag stays inside it. */
function NavRun({
  group,
  test,
  unanswered,
  currentIndex,
  states,
  grid,
  onJump,
  onReorder,
}: {
  group: NavGroup;
  test: SpringboardTest;
  unanswered: Set<string>;
  currentIndex: number;
  states: QuestionNavStates;
  grid: string;
  onJump: (index: number) => void;
  onReorder?: QuestionNavPanelProps["onReorder"];
}) {
  const { t } = useI18n();
  const ids = group.indices.map((index) => test.nodes[index].id);
  const sortable = Boolean(onReorder) && ids.length > 1;
  // A drag ends with a click on the chip it moved; that click is not a jump.
  const dragged = useRef(false);
  const sensors = useSensors(
    // A mouse drags after a short move, so a click still jumps.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A finger drags after a hold, so a swipe still scrolls the list.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    // Space picks up and drops; Enter stays the chip's jump.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    dragged.current = true;
    window.setTimeout(() => (dragged.current = false), 0);
    if (!over || active.id === over.id || !onReorder) return;
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    onReorder(group.key || null, next);
  };
  const chips = group.indices.map((index) => {
    const node = test.nodes[index];
    const props: NavChipProps = {
      number: index + 1,
      title: node.title || t("exercise.questionNav.questionNo", "Question {n}", { n: index + 1 }),
      isCurrent: index === currentIndex,
      isDone: !unanswered.has(node.id),
      states,
      onClick: () => (dragged.current ? undefined : onJump(index)),
    };
    return sortable ? <SortableNavChip key={node.id} id={node.id} {...props} /> : <NavChip key={node.id} {...props} />;
  });
  if (!sortable) return <div className={grid}>{chips}</div>;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable: t(
            "exercise.questionNav.reorderHint",
            "To move a question, press Space, use the arrow keys, then press Space again to drop it.",
          ),
        },
      }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <div className={grid}>{chips}</div>
      </SortableContext>
    </DndContext>
  );
}

/** The props a section run needs to draw its chips, shared by every card in a part. */
type RunProps = Omit<Parameters<typeof NavRun>[0], "group">;

/** A section's heading and chips in a card that drags by its grip within its part. */
/** The host's Remove for a part or section in the movable list; null hides it. */
const RemoveCollectionContext = createContext<QuestionNavPanelProps["onRemoveCollection"] | null>(null);

/** A heading's settings gear and its go-to-first-question, in the movable list. */
const HeadingActionsContext = createContext<{
  configure: ((collectionKey: string) => void) | null;
  jump: (index: number) => void;
} | null>(null);

/** A part's or section's settings and go-to buttons, beside its heading. */
function HeadingActions({ collectionKey, firstIndex }: { collectionKey: string | null | undefined; firstIndex: number | undefined }) {
  const { t } = useI18n();
  const actions = useContext(HeadingActionsContext);
  if (!actions || !collectionKey) return null;
  const button = cn(buttonTarget, "grid shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground");
  return (
    <>
      {firstIndex !== undefined ? (
        <button type="button" className={button} aria-label={t("exercise.questionNav.goToFirst", "Go to its first question")} onClick={() => actions.jump(firstIndex)}>
          <CornerDownRight className="size-4" />
        </button>
      ) : null}
      {actions.configure ? (
        <button type="button" className={button} aria-label={t("exercise.questionNav.settings", "Settings")} onClick={() => actions.configure?.(collectionKey)}>
          <Settings2 className="size-4" />
        </button>
      ) : null}
    </>
  );
}

/** A part's or section's Remove in the movable list, when the host offers one. */
function RemoveCollectionButton({ collectionKey, kind }: { collectionKey: string | null | undefined; kind: "part" | "section" }) {
  const { t } = useI18n();
  const remove = useContext(RemoveCollectionContext);
  if (!remove || !collectionKey) return null;
  return (
    <button
      type="button"
      className={cn(buttonTarget, "grid shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-error-bg hover:text-error")}
      aria-label={kind === "part" ? t("exercise.questionNav.removePart", "Remove this part") : t("exercise.questionNav.removeSection", "Remove this section")}
      onClick={() => remove(collectionKey, kind)}
    >
      <Trash2 className="size-4" />
    </button>
  );
}

function SectionCard({ id, group, run }: { id: string; group: NavGroup; run: RunProps }) {
  const { t } = useI18n();
  const drag = useSortable({ id });
  const heading = collectionHeading(group.section, t).section;
  return (
    <div
      ref={drag.setNodeRef}
      style={{ transform: CSS.Transform.toString(drag.transform), transition: drag.transition }}
      className={cn(
        "space-y-2 rounded-xl border-2 border-border bg-card p-2",
        drag.isDragging && "relative z-10 border-rose-300 shadow-lg",
      )}
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          className={cn(
            buttonTarget,
            "grid shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing",
          )}
          aria-label={t("exercise.questionNav.dragSection", "Drag to move this section")}
          {...drag.attributes}
          {...drag.listeners}
        >
          <GripVertical className="size-4" />
        </button>
        <p className="line-clamp-2 min-w-0 flex-1 pt-2.5 text-xs font-bold text-muted-foreground md:pointer-fine:pt-2">
          {heading || t("exercise.questionNav.untitledSection", "Section")}
        </p>
        <HeadingActions collectionKey={group.section?.appsheet_key} firstIndex={group.indices[0]} />
        <RemoveCollectionButton collectionKey={group.section?.appsheet_key} kind="section" />
      </div>
      <NavRun group={group} {...run} />
    </div>
  );
}

/** A part's section cards in one sortable list; a drop hands the part's new order to `onReorder`. */
function SectionCards({
  sections,
  run,
  onReorder,
}: {
  sections: NavGroup[];
  run: RunProps;
  onReorder: NonNullable<QuestionNavPanelProps["onReorder"]>;
}) {
  const { t } = useI18n();
  // Namespaced so a section id can't collide with a question's in the chips' contexts.
  const ids = sections.map((group) => `section:${group.key}:${group.indices[0]}`);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(sections[0].partKey, moveSection(run.test.nodes, sections, from, to));
  };
  const cards = sections.map((group, i) => <SectionCard key={ids[i]} id={ids[i]} group={group} run={run} />);
  if (sections.length < 2) return <div className="space-y-2">{cards}</div>;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable: t(
            "exercise.questionNav.reorderSectionHint",
            "To move a section, press Space or Enter on its handle, use the arrow keys, then press it again to drop it.",
          ),
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="space-y-2">{cards}</div>
      </SortableContext>
    </DndContext>
  );
}

/** A part's card in the movable list: its heading with a grip, its own questions and its section cards. */
function MovablePart({ unit, run, target }: { unit: NavPartUnit; run: RunProps; target: boolean }) {
  const { t } = useI18n();
  const drag = useSortable({ id: partDragId(unit.partKey ?? "") });
  const first = unit.blocks[0].loose[0] ?? unit.blocks[0].sections[0];
  return (
    <div
      ref={drag.setNodeRef}
      style={{ transform: CSS.Transform.toString(drag.transform), transition: drag.transition }}
      className={cn(
        "space-y-2 rounded-2xl border-2 border-dashed border-transparent p-1.5",
        target && "border-rose-300 bg-rose-50/60",
        drag.isDragging && "relative z-20 border-rose-300 bg-card shadow-lg",
      )}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={cn(
            buttonTarget,
            "grid shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing",
          )}
          aria-label={t("exercise.questionNav.dragPart", "Drag to move this part")}
          {...drag.attributes}
          {...drag.listeners}
        >
          <GripVertical className="size-4" />
        </button>
        <p className="min-w-0 flex-1 truncate text-[11px] font-extrabold text-rose-700">
          {collectionHeading(first.part, t).part || t("exercise.questionNav.untitledPart", "Part")}
        </p>
        <HeadingActions collectionKey={unit.partKey} firstIndex={(first as NavGroup | undefined)?.indices[0]} />
        <RemoveCollectionButton collectionKey={unit.partKey} kind="part" />
      </div>
      <SortableContext items={unit.sections.map(sectionDragId)} strategy={verticalListSortingStrategy}>
        {unit.blocks.map((block) => (
          <div key={`${block.partKey}:${(block.loose[0] ?? block.sections[0]).indices[0]}`} className="space-y-2">
            {block.loose.map((group) => (
              <NavRun key={`${group.key}:${group.indices[0]}`} group={group} {...run} />
            ))}
            {block.sections.map((group) => (
              <SectionCard key={sectionDragId(group)} id={sectionDragId(group)} group={group} run={run} />
            ))}
          </div>
        ))}
      </SortableContext>
    </div>
  );
}

/**
 * The editor's list with parts and sections that move: parts drag into a new
 * order by their grip, and a section drags within its part or onto another
 * part (its card, or a section in it). Questions outside any part stay where
 * they are. A drop hands the move to `onMove`.
 */
function MovableCollections({
  groups,
  run,
  onMove,
}: {
  groups: NavGroup[];
  run: RunProps;
  onMove: (move: CollectionMove) => void;
}) {
  const { t } = useI18n();
  const units = useMemo(() => navPartUnits(navPartBlocks(groups)), [groups]);
  const [overPart, setOverPart] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // A part only meets parts. A section meets the section under the pointer,
  // else the part under it (its end), else the nearest section (the keyboard).
  const collisions: CollisionDetection = (args) => {
    const active = String(args.active.id);
    const of = (prefix: string) => args.droppableContainers.filter((c) => String(c.id).startsWith(prefix));
    if (active.startsWith("part:")) return closestCenter({ ...args, droppableContainers: of("part:") });
    const sections = of("section:");
    const onSection = pointerWithin({ ...args, droppableContainers: sections });
    if (onSection.length) return onSection;
    const onPart = pointerWithin({ ...args, droppableContainers: of("part:") });
    if (onPart.length) return onPart;
    return closestCenter({ ...args, droppableContainers: sections });
  };
  // The part a dragged section would land in, outlined while it is over it.
  const partOf = (id: string | null) => {
    if (!id) return null;
    if (id.startsWith("part:")) return id.slice("part:".length);
    return units.find((unit) => unit.sections.some((group) => sectionDragId(group) === id))?.partKey ?? null;
  };
  const movable = units.filter((unit) => unit.partKey !== null);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      onDragOver={({ active, over }) =>
        setOverPart(String(active.id).startsWith("section:") ? partOf(over ? String(over.id) : null) : null)
      }
      onDragCancel={() => setOverPart(null)}
      onDragEnd={({ active, over }) => {
        setOverPart(null);
        const move = over ? collectionDrop(units, String(active.id), String(over.id)) : null;
        if (move) onMove(move);
      }}
      accessibility={{
        screenReaderInstructions: {
          draggable: t(
            "exercise.questionNav.moveHint",
            "To move a part or section, press Space or Enter on its handle, use the arrow keys, then press it again to drop it.",
          ),
        },
      }}
    >
      <SortableContext items={movable.map((unit) => partDragId(unit.partKey!))} strategy={verticalListSortingStrategy}>
        <div className="space-y-3">
          {units.map((unit) =>
            unit.partKey === null ? (
              // Questions outside any part: no card, nothing to drag.
              <div key={`loose:${unit.blocks[0].loose[0]?.indices[0]}`} className="space-y-2">
                {unit.blocks.flatMap((block) => block.loose).map((group) => (
                  <NavRun key={`${group.key}:${group.indices[0]}`} group={group} {...run} />
                ))}
              </div>
            ) : (
              <MovablePart key={partDragId(unit.partKey)} unit={unit} run={run} target={overPart === unit.partKey} />
            ),
          )}
        </div>
      </SortableContext>
    </DndContext>
  );
}

/**
 * The paper's question numbers under their part and section, each marked
 * current, done or blank (answers or keys, per `states`), with a legend and
 * the host's `actions` at the foot. `docked` draws it as a layout column from
 * `md` up, scrolling on its own; otherwise it is the content of the overlay
 * panel or phone sheet. With `onReorder`, chips drag within their run.
 */
export function QuestionNavPanel({
  test,
  answers,
  currentIndex,
  onJump,
  collectionByNode,
  actions,
  states = "answers",
  onReorder,
  onMoveCollection,
  onRemoveCollection,
  onConfigureCollection,
  onHide,
  docked = false,
  untitled = false,
}: QuestionNavPanelProps) {
  const { t } = useI18n();
  const groups = useMemo(() => navGroups(test.nodes, collectionByNode), [test.nodes, collectionByNode]);
  const unanswered = useMemo(() => new Set(unansweredNodeIds(test, answers)), [test, answers]);
  const listRef = useRef<HTMLDivElement>(null);
  // Keep the current question in view as the runner moves through a long paper.
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [currentIndex]);
  const doneLabel = states === "keys" ? t("exercise.questionNav.keySet", "Key set") : t("exercise.questionNav.answered", "Answered");
  const blankLabel = states === "keys" ? t("exercise.questionNav.noKey", "No key") : t("exercise.questionNav.blank", "Blank");
  // As many 44px chips (36px with a mouse) as the width holds, each capped so a
  // wide dialog doesn't stretch them into tiles.
  const grid =
    "grid grid-cols-[repeat(auto-fill,minmax(2.75rem,3rem))] gap-1.5 md:pointer-fine:grid-cols-[repeat(auto-fill,minmax(2.25rem,2.75rem))]";
  const title = t("exercise.questionNav.title", "Questions");

  const run: RunProps = { test, unanswered, currentIndex, states, grid, onJump, onReorder };
  // Editing: each section is a card that moves within its part, under a note on how.
  const editList = onReorder && onMoveCollection ? (
    <div className="space-y-4">
      <p className="rounded-lg bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
        {t(
          "exercise.questionNav.moveNote",
          "Drag a part by its handle to reorder the parts. Drag a section card by its handle within its part or onto another part. Drag a question number to move it within its section.",
        )}
      </p>
      <RemoveCollectionContext.Provider value={onRemoveCollection ?? null}>
      <HeadingActionsContext.Provider value={{ configure: onConfigureCollection ?? null, jump: onJump }}>
        <MovableCollections groups={groups} run={run} onMove={onMoveCollection} />
      </HeadingActionsContext.Provider>
      </RemoveCollectionContext.Provider>
    </div>
  ) : onReorder ? (
    <div className="space-y-4">
      <p className="rounded-lg bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
        {t(
          "exercise.questionNav.reorderNote",
          "Drag a section card by its handle to move the whole section within its part. Drag a question number to move it within its section.",
        )}
      </p>
      {navPartBlocks(groups).map((block) => {
        const first = block.loose[0] ?? block.sections[0];
        return (
          <div key={`${block.partKey}:${first.indices[0]}`} className="space-y-2">
            {first.part ? (
              <p className="text-[11px] font-extrabold text-rose-700">{collectionHeading(first.part, t).part}</p>
            ) : null}
            {block.loose.map((group) => (
              <NavRun key={`${group.key}:${group.indices[0]}`} group={group} {...run} />
            ))}
            {block.sections.length ? <SectionCards sections={block.sections} run={run} onReorder={onReorder} /> : null}
          </div>
        );
      })}
    </div>
  ) : null;

  const list = editList ?? (
    <div className="space-y-4">
      {groups.map((group) => {
        const heading = collectionHeading(group.section ?? group.part, t);
        return (
          <div key={`${group.key}:${group.indices[0]}`} className="space-y-2">
            {group.part ? (
              <p className="text-[11px] font-extrabold text-rose-700">{collectionHeading(group.part, t).part}</p>
            ) : null}
            {group.section && heading.section ? (
              <p className="line-clamp-2 text-xs font-bold text-muted-foreground">{heading.section}</p>
            ) : null}
            <NavRun
              group={group}
              test={test}
              unanswered={unanswered}
              currentIndex={currentIndex}
              states={states}
              grid={grid}
              onJump={onJump}
              onReorder={onReorder}
            />
          </div>
        );
      })}
    </div>
  );
  const legend = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-rose-600" />{t("exercise.questionNav.current", "Current")}</span>
      <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-mint-bg" />{doneLabel}</span>
      <span className="inline-flex items-center gap-1.5">
        <span className={cn("size-3 rounded border-2 border-dashed", states === "keys" ? "border-butter-700/50 bg-butter-bg/40" : "border-border")} />
        {blankLabel}
      </span>
    </div>
  );

  if (!docked) {
    return (
      <div ref={listRef}>
        {untitled ? null : <p className="mb-3 text-sm font-extrabold text-foreground">{title}</p>}
        {list}
        <div className="mt-4 border-t pt-3">{legend}</div>
        {actions ? <div className="mt-3 flex flex-col gap-2 border-t pt-3">{actions}</div> : null}
      </div>
    );
  }
  return (
    <aside
      aria-label={title}
      // About a quarter of the screen, within bounds a chip grid and a heading can live with.
      className="hidden w-[clamp(15rem,24vw,22rem)] shrink-0 flex-col border-r bg-card md:flex"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
        <p className="text-sm font-extrabold text-foreground">{title}</p>
        {onHide ? (
          <Button variant="ghost" size="sm" onClick={onHide}>
            <PanelLeftClose className="size-4" />
            {t("exercise.questionNav.hide", "Hide")}
          </Button>
        ) : null}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{list}</div>
      <div className="shrink-0 space-y-3 border-t px-4 py-3">
        {legend}
        {actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
      </div>
    </aside>
  );
}

/**
 * The question navigator's toggle for the runner's bottom bar: the position
 * and the done count. It opens the list as a side panel (a bottom sheet on a
 * phone, per the mobile contract). With `dock`, the host draws
 * `QuestionNavPanel docked` in its layout while `dock.shown`; from `md` up the
 * toggle then shows or hides that column instead, and the phone keeps the
 * sheet. `open` is CONTROLLED by the bottom bar — see NotesButton for why.
 */
export function QuestionNav({
  test,
  answers,
  currentIndex,
  onJump,
  open,
  onOpenChange,
  collectionByNode,
  actions,
  states = "answers",
  onReorder,
  onMoveCollection,
  onRemoveCollection,
  onConfigureCollection,
  dock,
}: {
  /** Each question's part/section, so the numbers sit under their headings. */
  collectionByNode?: Map<string, CollectionStub | null>;
  /** Extra controls under the numbers (the editor's new question, section and part). */
  actions?: ReactNode;
  test: SpringboardTest;
  answers: Record<string, ExerciseAnswer>;
  currentIndex: number;
  onJump: (index: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  states?: QuestionNavStates;
  /** As on `QuestionNavPanel`, for the overlay panel and the sheet. */
  onReorder?: QuestionNavPanelProps["onReorder"];
  /** As on `QuestionNavPanel`. */
  onMoveCollection?: QuestionNavPanelProps["onMoveCollection"];
  /** As on `QuestionNavPanel`. */
  onRemoveCollection?: QuestionNavPanelProps["onRemoveCollection"];
  /** As on `QuestionNavPanel`. */
  onConfigureCollection?: QuestionNavPanelProps["onConfigureCollection"];
  /**
   * The docked column's visibility from `md` up. Without `onShownChange` the
   * column can't be hidden and the toggle only reports the position there.
   */
  dock?: { shown: boolean; onShownChange?: (shown: boolean) => void };
}) {
  const { t } = useI18n();
  const anchor = useExerciseTourAnchor("questionList");
  const isMobile = useIsMobile();
  const setOpen = onOpenChange;
  // The panel closes on Escape and on its backdrop.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => (event.key === "Escape" ? setOpen(false) : undefined);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const unanswered = useMemo(
    () => new Set(unansweredNodeIds(test, answers)),
    [test, answers],
  );
  const answeredCount = test.nodes.length - unanswered.size;
  // Zero-pad + monospace the counts so the toggle keeps a constant width and
  // doesn't nudge the bottom bar as you move between questions.
  const width = String(test.nodes.length).length;
  const pad = (n: number) => String(n).padStart(width, "0");

  // A one-question test needs no navigator (pagination handles it), unless it has actions.
  if (test.nodes.length < 2 && !actions) return null;

  // From `md` up a docked navigator lives in the layout, not in an overlay.
  const docked = Boolean(dock) && !isMobile;
  const expanded = docked ? Boolean(dock?.shown) : open;
  const toggle = () => (docked ? dock?.onShownChange?.(!dock.shown) : setOpen(!open));

  return (
    <div className="relative">
      {open
        ? // Portalled so a transformed footer can't trap it, with a backdrop
          // that closes it. A docked navigator keeps it to phones.
          createPortal(
            <>
              <button
                type="button"
                aria-label={t("exercise.questionNav.close", "Close")}
                className={cn("fixed inset-0 z-[59] cursor-default bg-black/30", dock && "md:hidden")}
                onClick={() => setOpen(false)}
              />
              <div
                role="dialog"
                aria-label={t("exercise.questionNav.title", "Questions")}
                className={cn(
                  "fixed z-[60] flex flex-col overflow-y-auto border-border bg-card shadow-xl",
                  // A bottom sheet on a phone, a side panel from `md` up.
                  "inset-x-0 bottom-0 max-h-[80dvh] rounded-t-3xl border-t-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
                  "md:inset-x-auto md:inset-y-0 md:left-0 md:max-h-none md:w-[min(90vw,24rem)] md:rounded-none md:border-r-2 md:border-t-0 md:pt-[max(1rem,env(safe-area-inset-top))]",
                  dock && "md:hidden",
                )}
              >
                <QuestionNavPanel
                  test={test}
                  answers={answers}
                  currentIndex={currentIndex}
                  onJump={(index) => {
                    onJump(index);
                    setOpen(false);
                  }}
                  collectionByNode={collectionByNode}
                  actions={actions}
                  states={states}
                  onReorder={onReorder}
                  onMoveCollection={onMoveCollection}
                  onRemoveCollection={onRemoveCollection}
                  onConfigureCollection={onConfigureCollection}
                />
              </div>
            </>,
            document.body,
          )
        : null}

      <button
        type="button"
        onClick={toggle}
        aria-expanded={expanded}
        // Docked, the toggle is the way back to a hidden list; say so on hover.
        title={
          docked && dock?.onShownChange
            ? dock.shown
              ? t("exercise.questionNav.hideList", "Hide questions")
              : t("exercise.questionNav.showList", "Show questions")
            : undefined
        }
        {...anchor}
        className={cn(
          // Compact below `sm`: the full "Question 001 / 104 · 040 done" would
          // push Next off an iPhone's screen (see PaginationBar).
          "relative z-10 inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-2.5 py-1.5 text-xs font-bold transition-colors sm:gap-2 sm:px-3.5 md:pointer-fine:min-h-9",
          expanded ? "border-rose-400 bg-rose-50 text-rose-700" : "border-border bg-card text-foreground hover:border-rose-200",
        )}
      >
        <LayoutGrid className="size-4" />
        <span>
          <span className="hidden sm:inline">{t("exercise.questionNav.question", "Question")} </span>
          <span className="font-mono tabular-nums">{pad(currentIndex + 1)}</span>
          {" / "}
          <span className="font-mono tabular-nums">{pad(test.nodes.length)}</span>
        </span>
        <span className="hidden text-muted-foreground sm:inline">
          · <span className="font-mono tabular-nums">{pad(answeredCount)}</span>{" "}
          {states === "keys" ? t("exercise.questionNav.keyed", "with keys") : t("exercise.questionNav.done", "done")}
        </span>
      </button>
    </div>
  );
}
