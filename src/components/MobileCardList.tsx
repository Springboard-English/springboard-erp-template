import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { isRowSelected, toggleRowSelection } from "@/lib/rowSelection";
// Relative: this type reaches the published .d.ts, where `@/` does not resolve.
import type { RowSelection } from "../lib/rowSelection";
import { cn } from "../lib/utils";
import EmptyState from "@/components/EmptyState";
import { useI18n } from "@/context/I18nContext";
import useIsMobile from "@/hooks/useIsMobile";

/** How close the list's bottom edge must get to the viewport before the next
 *  page is fetched. Roughly one thumb-flick of runway, so the rows are usually
 *  there by the time the reader arrives. */
const END_THRESHOLD_PX = 300;

/** Starting guess for a card's height, including the gap below it. Every card
 *  is measured for real once it mounts, so this only has to be close enough
 *  that the initial scrollbar is not wildly wrong. */
const ESTIMATED_CARD_PX = 180;

export function CardField({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-0.5", className)}>
      <dt className="truncate text-xs font-medium text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm text-foreground">{value ?? "-"}</dd>
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-border/70 bg-card p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="h-5 w-1/2 rounded-md bg-muted" />
        <div className="h-5 w-16 rounded-full bg-muted" />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-1">
            <div className="h-2 w-12 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface MobileCardListProps<T> {
  rows: T[];
  rowKey: (row: T) => string | number;
  renderCard: (row: T) => ReactNode;
  loading?: boolean;
  emptyMessage?: string;
  /** The next step under the empty message, as `SimpleDataTable`'s `emptyAction`. */
  emptyAction?: ReactNode;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  paginationMode?: "client" | "server";
  totalRowCount?: number;
  infiniteScroll?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  /** Resets how many rows are shown; client-side infinite scroll only. */
  resetKey?: string | number;
  /**
   * A failed page load. Without this the list has nowhere to put a failure:
   * the rows come back empty, `hasMore` goes false, and it announces "end of
   * content" for a list the reader is halfway through.
   */
  error?: string | null;
  onRetry?: () => void;
  className?: string;
  /** The same selection the desktop table takes. It only shows while `selectMode` is on. */
  selection?: RowSelection<T>;
  /**
   * Select mode, owned by the caller (e.g. a "Select" button in the toolbar).
   * While on, each card shows a tick box and a tap ticks it instead of
   * opening it; the card's own controls take no taps.
   */
  selectMode?: boolean;
}

/**
 * The phone's version of a table: a virtualised list of the caller's cards,
 * with infinite scroll by default, skeleton, empty and error states. With
 * `selection` and `selectMode`, tapping a card ticks it.
 */
export default function MobileCardList<T>({
  rows,
  rowKey,
  renderCard,
  loading = false,
  emptyMessage,
  emptyAction,
  page = 0,
  pageSize = 25,
  onPageChange,
  paginationMode = "client",
  totalRowCount,
  infiniteScroll: infiniteScrollProp,
  hasMore = false,
  onLoadMore,
  resetKey,
  error,
  onRetry,
  className,
  selection,
  selectMode = false,
}: MobileCardListProps<T>) {
  // This component only ever renders on a phone, and prev/next buttons are the
  // wrong shape there — so infinite scroll is the default and paging is the
  // opt-in, rather than the other way round. A caller that wired
  // `onPageChange` has explicitly asked for pager buttons, so it keeps them.
  const infiniteScroll = infiniteScrollProp ?? !onPageChange;

  const { t } = useI18n();
  const resolvedEmptyMessage = emptyMessage ?? t("mobileCardList.empty");
  const resolvedEndOfContentMessage = t("mobileCardList.endOfContent");
  const resolvedRetryMessage = t("mobileCardList.retry");
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const isMobileViewport = useIsMobile();

  // Only the client-side path needs this. A caller that passes `onLoadMore`
  // owns its own pages — it hands over the whole list it has walked so far —
  // so there is nothing here to reset.
  useEffect(() => {
    if (!infiniteScroll || onLoadMore) {
      return;
    }
    setVisibleCount(pageSize);
  }, [resetKey, pageSize, infiniteScroll, onLoadMore]);

  const listRef = useRef<HTMLDivElement>(null);
  const canLoadRef = useRef(false);
  const onLoadMoreRef = useRef(onLoadMore);
  const pageRef = useRef(page);
  const loadingRef = useRef(loading);
  const errorRef = useRef(error);
  onLoadMoreRef.current = onLoadMore;
  pageRef.current = page;
  loadingRef.current = loading;
  errorRef.current = error;

  if (infiniteScroll) {
    canLoadRef.current = onLoadMore
      ? hasMore
      : !loading && visibleCount < rows.length;
  }

  // No "already asked for this page" guard here. Every caller that passes
  // `onLoadMore` drives it from the query cache, which knows whether a fetch
  // is in flight and ignores a second request.
  const maybeLoadMore = () => {
    if (!onLoadMoreRef.current || !canLoadRef.current || loadingRef.current) {
      return;
    }
    onLoadMoreRef.current();
  };

  // One scroll-driven trigger. The list's own bottom edge is what matters, so
  // it is measured directly and no sentinel node is rendered.
  const requestLoadIfAtEnd = () => {
    const list = listRef.current;
    if (!list || !canLoadRef.current || loadingRef.current) {
      return;
    }
    // Do not spin on a failed page. The reader retries deliberately.
    if (errorRef.current) {
      return;
    }
    if (
      list.getBoundingClientRect().bottom - window.innerHeight >
      END_THRESHOLD_PX
    ) {
      return;
    }
    if (onLoadMoreRef.current) {
      maybeLoadMore();
      return;
    }
    setVisibleCount((previousCount) => previousCount + pageSize);
  };

  const requestLoadIfAtEndRef = useRef(requestLoadIfAtEnd);
  requestLoadIfAtEndRef.current = requestLoadIfAtEnd;

  // Coalesced to one measurement per frame. Scroll fires far more often than
  // that and every call here reads layout, which is the part worth rationing.
  // The "already queued" flag is deliberately separate from the frame id: the
  // id is only assigned once requestAnimationFrame returns, which is after the
  // callback has run if the frame resolves synchronously, and a flag written in
  // that order would latch on and wedge the list forever.
  const scheduledRef = useRef(false);
  const frameRef = useRef(0);
  const scheduleCheck = useCallback(() => {
    if (scheduledRef.current) {
      return;
    }
    scheduledRef.current = true;
    frameRef.current = requestAnimationFrame(() => {
      scheduledRef.current = false;
      requestLoadIfAtEndRef.current();
    });
  }, []);

  useEffect(() => {
    if (!infiniteScroll) {
      return;
    }

    // `capture: true` because scroll events do not bubble, and on several
    // screens the list scrolls inside a <main> rather than the document.
    // Capture sees those without having to hunt for the scroll container.
    window.addEventListener("scroll", scheduleCheck, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", scheduleCheck, { passive: true });
    scheduleCheck();

    return () => {
      window.removeEventListener("scroll", scheduleCheck, { capture: true });
      window.removeEventListener("resize", scheduleCheck);
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
      scheduledRef.current = false;
    };
  }, [infiniteScroll, scheduleCheck]);

  // Re-check whenever what is on screen changes: a page that does not fill the
  // viewport has to pull the next one without the user scrolling at all.
  useEffect(() => {
    if (!infiniteScroll) {
      return;
    }
    scheduleCheck();
  }, [
    infiniteScroll,
    scheduleCheck,
    rows,
    visibleCount,
    loading,
    hasMore,
    page,
  ]);

  // With `onLoadMore` the caller owns the pages and hands over everything it
  // has walked so far; without it, every row is already here and the list
  // reveals more of them as the reader arrives.
  const displayRowsForInfinite = onLoadMore
    ? rows
    : rows.slice(0, visibleCount);
  const total =
    paginationMode === "server" ? (totalRowCount ?? rows.length) : rows.length;
  const hasPrev = page > 0;
  const hasNext = (page + 1) * pageSize < total;
  const showPagination = !infiniteScroll && (hasPrev || hasNext);
  const standardDisplayRows =
    paginationMode === "client"
      ? rows.slice(page * pageSize, (page + 1) * pageSize)
      : rows;
  const activeRows = infiniteScroll ? displayRowsForInfinite : standardDisplayRows;
  const showEndOfContent =
    infiniteScroll &&
    !loading &&
    !error &&
    activeRows.length > 0 &&
    (onLoadMore ? !hasMore : visibleCount >= rows.length);

  // Virtualised, so a long list costs a bounded number of DOM nodes instead of
  // one card per row.
  //
  // The window variant is the right one here: these views scroll the document,
  // not an inner pane — the list screens have no scrollable ancestor, because
  // the desktop-only height clamp is gated to `md`.
  const [scrollMargin, setScrollMargin] = useState(0);
  const hasRows = activeRows.length > 0;

  useLayoutEffect(() => {
    const node = listRef.current;
    if (!node) {
      return;
    }
    // Where the list starts in the document — the virtualizer works in page
    // coordinates, so it needs the offset of the list itself.
    const measure = () =>
      setScrollMargin(node.getBoundingClientRect().top + window.scrollY);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [hasRows, isMobileViewport]);

  const virtualizer = useWindowVirtualizer({
    count: activeRows.length,
    estimateSize: () => ESTIMATED_CARD_PX,
    overscan: 6,
    scrollMargin,
    getItemKey: (index) => rowKey(activeRows[index]),
  });

  const selecting = Boolean(selection) && selectMode;
  const listId = useId();

  // One card in select mode: a 44px tick column beside the caller's card. The
  // card is `inert`, so neither a tap nor the keyboard reaches its own controls
  // (a View Details button would open instead of tick); its text still names
  // the checkbox for screen readers through `aria-labelledby`.
  const renderSelectableCard = (row: T) => {
    if (!selection) return renderCard(row);
    const cardId = `${listId}-card-${String(rowKey(row))}`;
    const checked = isRowSelected(selection.selected, row, rowKey);
    const selectable = !selection.disabled && (selection.isSelectable?.(row) ?? true);
    const toggle = () => {
      if (selectable) {
        selection.onChange(toggleRowSelection(selection.selected, row, rowKey));
      }
    };
    return (
      <div
        role="checkbox"
        aria-checked={checked}
        aria-labelledby={cardId}
        aria-disabled={!selectable}
        tabIndex={selectable ? 0 : -1}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            toggle();
          }
        }}
        className={cn(
          "flex items-stretch gap-1 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring",
          selectable ? "cursor-pointer" : "opacity-60",
        )}
      >
        <span className="flex min-h-11 w-11 shrink-0 items-center justify-center" aria-hidden>
          <Checkbox
            checked={checked}
            disabled={!selectable}
            tabIndex={-1}
            className="pointer-events-none"
          />
        </span>
        <div
          id={cardId}
          inert
          className={cn(
            // A ticking card has no way in, so its View Details button hides.
            "pointer-events-none min-w-0 flex-1 rounded-2xl [&_[data-slot=open-card-action]]:hidden",
            checked && "ring-2 ring-primary",
          )}
        >
          {renderCard(row)}
        </div>
      </div>
    );
  };

  // `md:hidden` alone only *hides* the list on desktop — it still mounts, and
  // with it the scroll listener and the accumulated-row state. Gate the render
  // too. It must stay below every hook so the hook order is stable across the
  // breakpoint.
  if (!isMobileViewport) {
    return null;
  }

  if (loading && activeRows.length === 0) {
    return (
      <div className={cn("space-y-3 md:hidden", className)}>
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  // A first page that failed is not an empty list, and must not be reported as
  // one — "no records" and "we could not load your records" are different
  // facts about the world.
  if (!loading && activeRows.length === 0 && error) {
    return (
      <div className={cn("md:hidden", className)}>
        <div className="rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-8 text-center">
          <p className="text-sm text-foreground">{error}</p>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 min-h-11 rounded-lg px-4 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {resolvedRetryMessage}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (!loading && activeRows.length === 0) {
    return (
      <div className={cn("md:hidden", className)}>
        <EmptyState title={resolvedEmptyMessage} action={emptyAction} />
      </div>
    );
  }

  return (
    <>
    {/* Outside the list, so the virtualizer's measured start stays the first card's. */}
    {selecting && selection?.disabled && selection.disabledReason ? (
      <p className="pb-3 text-sm text-muted-foreground md:hidden">{selection.disabledReason}</p>
    ) : null}
    <div ref={listRef} className={cn("md:hidden", className)}>
      {/* The spacer carries the full height of every row, measured or
          estimated, so the scrollbar and the load-more trigger both see the
          real end of the list even though only a window of cards is mounted. */}
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={virtualizer.measureElement}
            // `pb-3` rather than `space-y-3`: absolutely positioned items have
            // no margin collapsing to space them, and keeping the gap inside
            // the measured element keeps the maths honest.
            className="absolute left-0 top-0 w-full pb-3"
            style={{ transform: `translateY(${item.start - scrollMargin}px)` }}
          >
            {selecting
              ? renderSelectableCard(activeRows[item.index])
              : renderCard(activeRows[item.index])}
          </div>
        ))}
      </div>

      {infiniteScroll ? (
        <>
          {loading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : null}
          {error && !loading ? (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-4 text-center">
              <p className="text-sm text-foreground">{error}</p>
              {onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-2 min-h-11 rounded-lg px-4 text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {resolvedRetryMessage}
                </button>
              ) : null}
            </div>
          ) : null}
          {showEndOfContent ? (
            <div className="py-3 text-center text-xs font-medium text-muted-foreground">
              {resolvedEndOfContentMessage}
            </div>
          ) : null}
        </>
      ) : null}

      {showPagination ? (
        <div className="flex items-center justify-between border-t border-border/50 pt-3">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => onPageChange?.(page - 1)}
            className="flex min-h-11 items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="size-4" />
            Previous
          </button>
          <span className="text-sm text-muted-foreground">Page {page + 1}</span>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => onPageChange?.(page + 1)}
            className="flex min-h-11 items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
    </>
  );
}
