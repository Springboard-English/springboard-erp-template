import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Columns3, LayoutGrid, Rows3, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardField } from "@/components/MobileCardList";
import MobileCardList from "@/components/MobileCardList";
import SimpleDataTable from "@/components/SimpleDataTable";
import { useI18n } from "@/context/I18nContext";
import useInfiniteList from "@/hooks/useInfiniteList";
import useServerList from "@/hooks/useServerList";
import { DEFAULT_PAGE_SIZES, type PageSize } from "@/utils/cursorPagination";
// Relative: these types reach the published .d.ts, where `@/` does not resolve.
import type { SimpleDataTableColumn, SimpleDataTableProps } from "./SimpleDataTable";
import type { RowSelection } from "../lib/rowSelection";
import type { CursorPage } from "../utils/cursorPagination";
import { cn } from "../lib/utils";
import { buttonTarget, touchTargetHeight } from "@/lib/touchTarget";

/** How a `DataView` lays its rows out. */
export type DataViewDisplay = "table" | "cards" | "grouped" | "kanban";

/** One box of a grouped view, or one column of a kanban board. */
export interface DataViewGroup {
  key: string;
  title: ReactNode;
  /** A short tag beside the title, such as a status chip. */
  tag?: ReactNode;
  /** Opens the group's own record, from a link beside its title. */
  onOpen?: () => void;
}

/** One page of rows: the table's when `group` is null, else that group's. */
export type DataViewFetchPage<T> = (
  pageSize: number,
  cursor: string | null,
  group: DataViewGroup | null,
  signal?: AbortSignal,
) => Promise<CursorPage<T>>;

export interface DataViewProps<T> {
  display: DataViewDisplay;
  columns: Array<SimpleDataTableColumn<T>>;
  rowKey: (row: T) => string;
  /**
   * The list's invalidation prefix, filters included, as `useServerList` takes
   * it. Each group reads under it with its own key appended, so a mutation that
   * invalidates the prefix refreshes every box and column too.
   */
  queryKey: readonly unknown[];
  fetchPage: DataViewFetchPage<T>;
  /** The boxes or columns, in order. Needed by `grouped` and `kanban`. */
  groups?: DataViewGroup[];
  /** Rows a box or column reads at a time; Load more reads as many again. */
  groupPageSize?: number;
  /** With a search or filter on, a box with nothing matching hides. Kanban columns always show. */
  hideEmptyGroups?: boolean;
  /** Under the last box or column, e.g. a button that loads more groups. */
  groupsFooter?: ReactNode;
  onOpen?: (row: T) => void;
  /** A row as a card. Defaults to one built from the columns. */
  renderCard?: (row: T) => ReactNode;
  emptyMessage?: string;
  loadingMessage?: string;
  /** sessionStorage scope for the table's page, as `useServerList` takes it. */
  scope?: string;
  /** Ticked rows, in `table` mode only. */
  selection?: RowSelection<T>;
  selectMode?: boolean;
  /** Anything else the table takes, such as a hovered-row pane. */
  tableProps?: Partial<SimpleDataTableProps<T>>;
  className?: string;
}

const CARD_SHELL =
  "w-full rounded-2xl border border-border/70 bg-card p-4 text-left shadow-[0_2px_10px_-4px_rgba(0,0,0,0.1)]";

/**
 * One list, drawn the way `display` says: a paged table, a grid of cards,
 * boxes per group (`grouped`) or columns per group (`kanban`). The caller gives
 * the columns and one page fetcher; the view does the paging. Boxes and
 * columns read `groupPageSize` rows (5) at a time with Load more.
 */
export default function DataView<T>(props: DataViewProps<T>) {
  const { display, className } = props;
  return (
    <div className={cn("flex min-h-0 flex-col md:flex-1", className)} data-display={display}>
      {display === "table" ? <TableDisplay {...props} /> : null}
      {display === "cards" ? <CardsDisplay {...props} /> : null}
      {display === "grouped" ? <GroupedDisplay {...props} /> : null}
      {display === "kanban" ? <KanbanDisplay {...props} /> : null}
    </div>
  );
}

/** The card for a row: the caller's, or the first column as its title over the rest as fields. */
function useCard<T>({ columns, renderCard, onOpen }: DataViewProps<T>) {
  return useCallback(
    (row: T): ReactNode => {
      const body = renderCard ? (
        renderCard(row)
      ) : (
        <ColumnCard row={row} columns={columns} />
      );
      // A caller's own card brings its own surface and tap.
      if (renderCard) return body;
      return onOpen ? (
        <button type="button" className={cn(CARD_SHELL, "transition-colors hover:bg-muted/30")} onClick={() => onOpen(row)}>
          {body}
        </button>
      ) : (
        <div className={CARD_SHELL}>{body}</div>
      );
    },
    [columns, renderCard, onOpen],
  );
}

/** A row's card built from its columns: the first is the title, each other one with a text header a field. */
function ColumnCard<T>({ row, columns }: { row: T; columns: Array<SimpleDataTableColumn<T>> }) {
  const [title, ...rest] = columns;
  // A column with no text header is a row control, such as a delete button.
  const fields = rest.filter((column) => typeof column.header === "string" && column.header);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="font-semibold leading-snug text-foreground">{title?.render(row)}</div>
      {fields.length ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          {fields.map((column) => (
            <CardField
              key={column.id}
              label={String(column.header)}
              value={column.render(row)}
              className="min-w-0 [overflow-wrap:anywhere]"
            />
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/** The paged table on desktop and its cards on a phone, over one server list. */
function TableDisplay<T>(props: DataViewProps<T>) {
  const { t } = useI18n();
  const { columns, rowKey, queryKey, fetchPage, onOpen, scope, selection, selectMode, tableProps } = props;
  const card = useCard(props);
  const list = useServerList<T>({
    scope,
    queryKey,
    fetchPage: (size, cursor, signal) => fetchPage(size, cursor, null, signal),
  });
  const emptyMessage = props.emptyMessage ?? t("dataView.empty", "Nothing to show.");
  return (
    <>
      <MobileCardList
        rows={list.mobile.rows}
        rowKey={rowKey}
        renderCard={card}
        loading={list.mobile.loading}
        emptyMessage={emptyMessage}
        infiniteScroll
        hasMore={list.mobile.hasMore}
        onLoadMore={list.mobile.loadMore}
        error={list.mobile.error ? (list.mobile.error.message || t("dataView.loadFailed", "Could not load this list.")) : null}
        onRetry={list.mobile.retry}
        selection={selection}
        selectMode={selectMode}
      />
      <SimpleDataTable
        desktopOnly
        fill
        columns={columns}
        rows={list.rows}
        rowKey={rowKey}
        selection={selection}
        loadingMessage={props.loadingMessage}
        emptyMessage={emptyMessage}
        {...list.tableProps}
        pageSizeOptions={DEFAULT_PAGE_SIZES}
        onRowClick={onOpen}
        {...tableProps}
      />
    </>
  );
}

/** Every row as a card, in a grid, read a page at a time with Load more. */
function CardsDisplay<T>(props: DataViewProps<T>) {
  const { t } = useI18n();
  const { rowKey, queryKey, fetchPage } = props;
  const card = useCard(props);
  const list = useInfiniteList<T, string>({
    queryKey: [...queryKey, "dataView:cards"],
    fetchPage: async ({ pageParam, signal }) => {
      const page = await fetchPage(25 as PageSize, pageParam, null, signal);
      return { items: page.items, nextPageParam: page.items.length ? page.nextCursor : null };
    },
  });
  if (!list.loading && !list.error && list.rows.length === 0) {
    return <EmptyLine>{props.emptyMessage ?? t("dataView.empty", "Nothing to show.")}</EmptyLine>;
  }
  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1 md:overflow-y-auto">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.rows.map((row) => (
          <div key={rowKey(row)} className="min-w-0">
            {card(row)}
          </div>
        ))}
      </div>
      <MoreButton list={list} />
    </div>
  );
}

/** One box per group, each its own small table (cards on a phone) with Load more. */
function GroupedDisplay<T>(props: DataViewProps<T>) {
  const { t } = useI18n();
  const groups = props.groups ?? [];
  const hideEmpty = props.hideEmptyGroups ?? true;
  const [emptyKeys, setEmptyKeys] = useState<ReadonlySet<string>>(new Set());
  const onSettled = useCallback((key: string, empty: boolean) => {
    setEmptyKeys((previous) => {
      if (previous.has(key) === empty) return previous;
      const next = new Set(previous);
      if (empty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const allEmpty = groups.length > 0 && groups.every((group) => emptyKeys.has(group.key));
  return (
    <div className="flex flex-col gap-5 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1">
      {groups.map((group) => (
        <GroupBox key={group.key} {...props} group={group} hideWhenEmpty={hideEmpty} onSettled={onSettled} />
      ))}
      {groups.length === 0 || (hideEmpty && allEmpty) ? (
        <EmptyLine>{props.emptyMessage ?? t("dataView.empty", "Nothing to show.")}</EmptyLine>
      ) : null}
      {props.groupsFooter}
    </div>
  );
}

/** Columns side by side, one per group, scrolled sideways; each reads its rows with Load more. */
function KanbanDisplay<T>(props: DataViewProps<T>) {
  const groups = props.groups ?? [];
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:min-h-0 md:flex-1 md:snap-none md:px-0">
      {groups.map((group) => (
        <KanbanColumn key={group.key} {...props} group={group} />
      ))}
      {props.groupsFooter}
    </div>
  );
}

interface GroupListProps<T> extends DataViewProps<T> {
  group: DataViewGroup;
}

/** A group's rows, read `groupPageSize` at a time, under the list's key plus the group's. */
function useGroupRows<T>({ queryKey, fetchPage, group, groupPageSize = 5 }: GroupListProps<T>) {
  return useInfiniteList<T, string>({
    queryKey: [...queryKey, "dataView:group", group.key],
    fetchPage: async ({ pageParam, signal }) => {
      const page = await fetchPage(groupPageSize, pageParam, group, signal);
      return { items: page.items, nextPageParam: page.items.length ? page.nextCursor : null };
    },
  });
}

/** A group's title row: name, tag, how many rows are loaded, and a link to the group itself. */
function GroupHeading({
  group,
  count,
  more,
  open,
  onToggle,
}: {
  group: DataViewGroup;
  count: number | null;
  more: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const { t } = useI18n();
  const countLabel = count === null ? null : more ? `${count}+` : String(count);
  const title = (
    <>
      {onToggle ? (
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
          aria-hidden
        />
      ) : null}
      <h3 className="truncate text-base font-semibold text-foreground">{group.title}</h3>
      {group.tag}
      {countLabel ? <span className="text-sm tabular-nums text-muted-foreground">{countLabel}</span> : null}
    </>
  );
  return (
    <div className="flex min-w-0 items-center gap-2">
      {onToggle ? (
        <button
          type="button"
          className={cn(touchTargetHeight, "flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-muted/40")}
          aria-expanded={open}
          onClick={onToggle}
        >
          {title}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-2 px-1 py-1">{title}</div>
      )}
      {group.onOpen ? (
        <Button type="button" size="sm" variant="ghost" className="ml-auto shrink-0" onClick={group.onOpen}>
          {t("dataView.openGroup", "Open")}
        </Button>
      ) : null}
    </div>
  );
}

/** One collapsible box of a grouped view; tells the view when it settles empty, so an empty one can hide. */
function GroupBox<T>(
  props: GroupListProps<T> & { hideWhenEmpty: boolean; onSettled: (key: string, empty: boolean) => void },
) {
  const { t } = useI18n();
  const { group, columns, rowKey, onOpen, hideWhenEmpty, onSettled } = props;
  const [open, setOpen] = useState(true);
  const list = useGroupRows(props);
  const card = useCard(props);
  const settledEmpty = !list.loading && !list.error && list.rows.length === 0;
  const settled = !list.loading || list.rows.length > 0;
  useEffect(() => {
    if (settled) onSettled(group.key, settledEmpty);
  }, [settled, settledEmpty, group.key, onSettled]);
  if (hideWhenEmpty && settledEmpty) return null;

  const emptyMessage = list.error
    ? list.error.message || t("dataView.loadFailed", "Could not load this list.")
    : (props.emptyMessage ?? t("dataView.groupEmpty", "Nothing here yet."));
  return (
    <section className="flex flex-col gap-2" data-group={group.key}>
      <GroupHeading
        group={group}
        count={settled ? list.rows.length : null}
        more={list.hasMore}
        open={open}
        onToggle={() => setOpen((value) => !value)}
      />
      {open ? (
        <>
          <div className="flex flex-col gap-2 md:hidden">
            {list.rows.length === 0 ? (
              <EmptyLine>{list.loading ? props.loadingMessage ?? t("dataView.loading", "Loading...") : emptyMessage}</EmptyLine>
            ) : (
              list.rows.map((row) => <div key={rowKey(row)}>{card(row)}</div>)
            )}
          </div>
          <SimpleDataTable
            desktopOnly
            // Load more replaces the pager: every row read so far is on the one page.
            classNames={{ headRow: "bg-muted/40", footer: "hidden" }}
            columns={columns}
            rows={list.rows}
            rowKey={rowKey}
            loading={list.loading && list.rows.length === 0}
            loadingMessage={props.loadingMessage}
            emptyMessage={emptyMessage}
            paginationMode="client"
            page={0}
            pageSize={Math.max(list.rows.length, 1)}
            onPageChange={() => undefined}
            onPageSizeChange={() => undefined}
            onRowClick={onOpen}
          />
          <MoreButton list={list} />
        </>
      ) : null}
    </section>
  );
}

/** One kanban column: its heading over its cards, read a few at a time. */
function KanbanColumn<T>(props: GroupListProps<T>) {
  const { t } = useI18n();
  const { group, rowKey } = props;
  const list = useGroupRows(props);
  const card = useCard(props);
  const settled = !list.loading || list.rows.length > 0;
  return (
    <section
      className="flex w-[85vw] shrink-0 snap-start flex-col gap-2 rounded-2xl border border-border/70 bg-muted/30 p-2 sm:w-72 md:min-h-0"
      data-group={group.key}
    >
      <GroupHeading group={group} count={settled ? list.rows.length : null} more={list.hasMore} />
      <div className="flex flex-col gap-2 md:min-h-0 md:flex-1 md:overflow-y-auto">
        {list.rows.map((row) => (
          <div key={rowKey(row)}>{card(row)}</div>
        ))}
        {list.rows.length === 0 ? (
          <EmptyLine>
            {list.loading
              ? (props.loadingMessage ?? t("dataView.loading", "Loading..."))
              : list.error
                ? list.error.message || t("dataView.loadFailed", "Could not load this list.")
                : t("dataView.groupEmpty", "Nothing here yet.")}
          </EmptyLine>
        ) : null}
        <MoreButton list={list} />
      </div>
    </section>
  );
}

/** Load more under a box, column or card grid; after a failed page, Retry. */
function MoreButton({ list }: { list: ReturnType<typeof useInfiniteList<unknown>> }) {
  const { t } = useI18n();
  const more = list.hasMore || (list.error && list.rows.length > 0);
  if (!more) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="self-start"
      disabled={list.loading}
      onClick={list.error ? list.retry : list.loadMore}
    >
      {list.loading
        ? t("dataView.loading", "Loading...")
        : list.error
          ? t("dataView.retry", "Retry")
          : t("dataView.loadMore", "Load more")}
    </Button>
  );
}

/** A quiet one-line message where rows would be. */
function EmptyLine({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

const DISPLAY_ICONS: Record<DataViewDisplay, ReactNode> = {
  table: <Table2 className="size-4" aria-hidden />,
  cards: <LayoutGrid className="size-4" aria-hidden />,
  grouped: <Rows3 className="size-4" aria-hidden />,
  kanban: <Columns3 className="size-4" aria-hidden />,
};

export interface DataViewSwitchProps {
  value: DataViewDisplay;
  onChange: (display: DataViewDisplay) => void;
  /** The displays this list offers, in order. */
  options: readonly DataViewDisplay[];
  /** Replaces a display's default name, such as "By group" for `grouped`. */
  labels?: Partial<Record<DataViewDisplay, string>>;
  className?: string;
}

/** The segmented switch between a list's displays, icon and name; the name hides on a phone. */
export function DataViewSwitch({ value, onChange, options, labels, className }: DataViewSwitchProps) {
  const { t } = useI18n();
  const names = useMemo<Record<DataViewDisplay, string>>(
    () => ({
      table: labels?.table ?? t("dataView.display.table", "Table"),
      cards: labels?.cards ?? t("dataView.display.cards", "Cards"),
      grouped: labels?.grouped ?? t("dataView.display.grouped", "Grouped"),
      kanban: labels?.kanban ?? t("dataView.display.kanban", "Board"),
    }),
    [labels, t],
  );
  return (
    <div
      role="radiogroup"
      aria-label={t("dataView.display.label", "Display")}
      className={cn("inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border bg-background p-1", className)}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          title={names[option]}
          onClick={() => onChange(option)}
          className={cn(
            buttonTarget,
            "inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
            value === option && "bg-muted text-foreground",
          )}
        >
          {DISPLAY_ICONS[option]}
          <span className="hidden sm:inline">{names[option]}</span>
        </button>
      ))}
    </div>
  );
}
