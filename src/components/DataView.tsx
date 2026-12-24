import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Columns3, LayoutGrid, Rows3, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardField } from "@/components/MobileCardList";
import MobileCardList from "@/components/MobileCardList";
import SimpleDataTable from "@/components/SimpleDataTable";
import { useI18n } from "@/context/I18nContext";
import useInfiniteList from "@/hooks/useInfiniteList";
import type { InfiniteList } from "../hooks/useInfiniteList";
import useServerList from "@/hooks/useServerList";
import type { ServerList } from "../hooks/useServerList";
import { DEFAULT_PAGE_SIZES } from "@/utils/cursorPagination";
// Relative: these types reach the published .d.ts, where `@/` does not resolve.
import type { SimpleDataTableColumn, SimpleDataTableProps } from "./SimpleDataTable";
import type { MobileCardListProps } from "./MobileCardList";
import type { CursorPage } from "../utils/cursorPagination";
import { cn } from "../lib/utils";
import { buttonTarget, touchTargetHeight } from "@/lib/touchTarget";
import OpenCard, { CARD_SHELL_CLASS } from "@/components/OpenCard";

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

/**
 * One page of rows: the table's when `group` is null, else that group's. On a
 * kanban board with `subgroups`, `subgroup` is the swimlane, so the page is one
 * cell (column × lane); everywhere else it is null.
 */
export type DataViewFetchPage<T> = (
  pageSize: number,
  cursor: string | null,
  group: DataViewGroup | null,
  signal?: AbortSignal,
  subgroup?: DataViewGroup | null,
) => Promise<CursorPage<T>>;

/** Everything `SimpleDataTable` takes, passed through to the table display as is. */
export type DataViewTableProps<T> = Partial<
  Omit<SimpleDataTableProps<T>, "columns" | "rowKey" | "rows" | "desktopOnly">
>;

/**
 * Where the rows come from, one of three: `rows` the caller holds (a client
 * list, a detail table, a page it read itself), `list` from the caller's own
 * `useServerList`, or `queryKey` + `fetchPage` for the view to page itself.
 */
export interface DataViewProps<T> extends DataViewTableProps<T> {
  /** Defaults to `table`. */
  display?: DataViewDisplay;
  columns: Array<SimpleDataTableColumn<T>>;
  rowKey: (row: T) => string;
  rows?: T[];
  list?: ServerList<T>;
  /**
   * The list's invalidation prefix, filters included, as `useServerList` takes
   * it. Each group reads under it with its own key appended, so a mutation that
   * invalidates the prefix refreshes every box and column too.
   */
  queryKey?: readonly unknown[];
  fetchPage?: DataViewFetchPage<T>;
  /** sessionStorage scope for the table's page when the view pages itself. */
  scope?: string;
  /** The boxes or columns, in order. With `rows`, defaults to each `groupBy` key in first-seen order. */
  groups?: DataViewGroup[];
  /** With `rows`, the group a row falls in. */
  groupBy?: (row: T) => string;
  /**
   * Kanban only: swimlanes, in order. Each lane repeats the board's columns and
   * holds the rows of that lane, such as topic columns in subtopic lanes. With
   * `rows`, defaults to each `subgroupBy` key in first-seen order.
   */
  subgroups?: DataViewGroup[];
  /** With `rows`, the swimlane a row falls in; required for lanes over `rows`. */
  subgroupBy?: (row: T) => string;
  /** Rows a box or column shows at a time; Load more shows as many again. */
  groupPageSize?: number;
  /** A box with nothing in it hides. Kanban columns always show. */
  hideEmptyGroups?: boolean;
  /** Under the last box or column, e.g. a button that loads more groups. */
  groupsFooter?: ReactNode;
  /** Opens a row: the table's row click and a built card's tap. */
  onOpen?: (row: T) => void;
  /** Whether a row opens; a built card for a row that doesn't has no tap or Details. */
  canOpen?: (row: T) => boolean;
  /** A row as a card. Defaults to one built from the columns. */
  renderCard?: (row: T) => ReactNode;
  /** What a phone shows in `table`: cards (default), the table itself, or nothing. */
  phone?: "cards" | "table" | "none";
  /** Overrides for the phone's card list, such as its own rows or Load more. */
  cards?: Partial<MobileCardListProps<T>>;
  /** Select mode on the phone's cards, owned by the caller's Select toggle. */
  selectMode?: boolean;
  /** Wraps the desktop table only, e.g. in a pane beside it; the phone cards stay outside. */
  wrapTable?: (table: ReactNode) => ReactNode;
  /** Replaces the `cards` display's grid classes, e.g. one column of wide cards. */
  cardGridClassName?: string;
  /** Classes on the wrapper of the `cards`, `grouped` and `kanban` displays. */
  viewClassName?: string;
}

const noop = () => undefined;

/** A row click that skips rows `canOpen` refuses; unchanged without `canOpen`. */
function openableOnly<T>(open: ((row: T) => void) | undefined, canOpen: ((row: T) => boolean) | undefined) {
  if (!open || !canOpen) return open;
  return (row: T) => {
    if (canOpen(row)) open(row);
  };
}

const CARD_SHELL = CARD_SHELL_CLASS;

/**
 * One data table, drawn the way `display` says: a paged table with phone
 * cards, a grid of cards, boxes per group (`grouped`) or columns per group
 * (`kanban`). Rows come from the caller (`rows`), the caller's server list
 * (`list`) or a fetcher the view pages (`fetchPage`). Boxes and columns show
 * `groupPageSize` rows (5) at a time with Load more.
 */
export default function DataView<T>(props: DataViewProps<T>) {
  const display = props.display ?? "table";
  if (display === "table") {
    if (props.list) return <TableDisplay {...props} list={props.list} />;
    if (props.fetchPage) return <FetchedTableDisplay {...props} fetchPage={props.fetchPage} />;
    return <RowsTableDisplay {...props} rows={props.rows ?? []} />;
  }
  return (
    <div className={cn("flex min-h-0 flex-col md:flex-1", props.viewClassName)} data-display={display}>
      {display === "cards" ? <CardsDisplay {...props} /> : null}
      {display === "grouped" ? <GroupedDisplay {...props} /> : null}
      {display === "kanban" ? <KanbanDisplay {...props} /> : null}
    </div>
  );
}

/** The card for a row: the caller's, or the first column as its title over the rest as fields. */
function useCard<T>({ columns, renderCard, onOpen, onRowClick, canOpen }: DataViewProps<T>) {
  const open = onOpen ?? onRowClick;
  return useCallback(
    (row: T): ReactNode => {
      // A caller's own card brings its own surface and tap.
      if (renderCard) return renderCard(row);
      const body = <ColumnCard row={row} columns={columns} />;
      return open && (canOpen?.(row) ?? true) ? (
        <ColumnOpenCard row={row} columns={columns} onOpen={() => open(row)} />
      ) : (
        <div className={CARD_SHELL}>{body}</div>
      );
    },
    [columns, renderCard, open, canOpen],
  );
}

/** A column card that opens its row, its Details link named after the card's title. */
function ColumnOpenCard<T>({ row, columns, onOpen }: { row: T; columns: Array<SimpleDataTableColumn<T>>; onOpen: () => void }) {
  const titleId = useId();
  return (
    <OpenCard onOpen={onOpen} titleId={titleId}>
      <ColumnCard row={row} columns={columns} titleId={titleId} />
    </OpenCard>
  );
}

/** A row's card built from its columns: the first is the title, each other one with a text header a field. */
function ColumnCard<T>({ row, columns, titleId }: { row: T; columns: Array<SimpleDataTableColumn<T>>; titleId?: string }) {
  const [title, ...rest] = columns;
  // A column with no text header is a row control, such as a delete button.
  const fields = rest.filter((column) => typeof column.header === "string" && column.header);
  return (
    <div className="flex flex-col gap-2.5">
      <div id={titleId} className="font-semibold leading-snug text-foreground">{title?.render(row)}</div>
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

/** The props a table display draws from, after its source is resolved. */
interface ResolvedTable<T> {
  rows: T[];
  /** Paging the caller did not pass; a controlled caller's own props win. */
  paging: Partial<SimpleDataTableProps<T>>;
  cards: Partial<MobileCardListProps<T>>;
}

/** The table on desktop and, below `md`, the cards, the same table or nothing, as `phone` says. */
function TableSurface<T>({ props, resolved }: { props: DataViewProps<T>; resolved: ResolvedTable<T> }) {
  const {
    display: _display,
    rows: _rows,
    list: _list,
    queryKey: _queryKey,
    fetchPage: _fetchPage,
    scope: _scope,
    groups: _groups,
    groupBy: _groupBy,
    subgroups: _subgroups,
    subgroupBy: _subgroupBy,
    groupPageSize: _groupPageSize,
    hideEmptyGroups: _hideEmptyGroups,
    groupsFooter: _groupsFooter,
    onOpen,
    canOpen,
    onRowClick,
    renderCard: _renderCard,
    phone = "cards",
    cards,
    selectMode,
    wrapTable,
    viewClassName: _viewClassName,
    cardGridClassName: _cardGridClassName,
    columns,
    rowKey,
    ...tableProps
  } = props;
  const card = useCard(props);
  const table = (
    <SimpleDataTable
      columns={columns}
      rowKey={rowKey}
      rows={resolved.rows}
      // A controlled caller passes all four; otherwise `paging` fills them.
      page={0}
      pageSize={25}
      onPageChange={noop}
      onPageSizeChange={noop}
      {...resolved.paging}
      {...tableProps}
      onRowClick={openableOnly(onRowClick ?? onOpen, canOpen)}
      desktopOnly={phone !== "table"}
    />
  );
  return (
    <>
      {phone === "cards" ? (
        <MobileCardList
          rowKey={rowKey}
          renderCard={card}
          emptyMessage={tableProps.emptyMessage}
          emptyAction={tableProps.emptyAction}
          selection={tableProps.selection}
          selectMode={selectMode}
          {...resolved.cards}
          {...cards}
          rows={cards?.rows ?? resolved.cards.rows ?? resolved.rows}
        />
      ) : null}
      {wrapTable ? wrapTable(table) : table}
    </>
  );
}

/** A table over the caller's server list: its page on desktop, its infinite copy on a phone. */
function TableDisplay<T>(props: DataViewProps<T> & { list: ServerList<T> }) {
  const { t } = useI18n();
  const { list } = props;
  return (
    <TableSurface
      props={props}
      resolved={{
        rows: list.rows,
        paging: { pageSizeOptions: DEFAULT_PAGE_SIZES, ...list.tableProps },
        cards: {
          rows: list.mobile.rows,
          loading: list.mobile.loading,
          infiniteScroll: true,
          hasMore: list.mobile.hasMore,
          onLoadMore: list.mobile.loadMore,
          error: list.mobile.error ? list.mobile.error.message || t("dataView.loadFailed", "Could not load this list.") : null,
          onRetry: list.mobile.retry,
        },
      }}
    />
  );
}

/** A table the view pages itself, through `useServerList` over `fetchPage`. */
function FetchedTableDisplay<T>(props: DataViewProps<T> & { fetchPage: DataViewFetchPage<T> }) {
  const { fetchPage } = props;
  const list = useServerList<T>({
    scope: props.scope,
    queryKey: props.queryKey ?? ["dataView"],
    fetchPage: (size, cursor, signal) => fetchPage(size, cursor, null, signal),
  });
  return <TableDisplay {...props} list={list} />;
}

/** A table over rows in hand, paged by the caller's props or, without them, a page at a time here. */
function RowsTableDisplay<T>(props: DataViewProps<T> & { rows: T[] }) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const controlled = props.onPageChange !== undefined;
  return (
    <TableSurface
      props={props}
      resolved={{
        rows: props.rows,
        paging: controlled
          ? {}
          : {
              paginationMode: "client",
              page,
              pageSize,
              onPageChange: setPage,
              onPageSizeChange: (size: number) => {
                setPageSize(size);
                setPage(0);
              },
            },
        cards: { loading: props.loading },
      }}
    />
  );
}

/** Every row as a card, in a grid: a server list pages it, anything else shows more with Load more. */
function CardsDisplay<T>(props: DataViewProps<T>) {
  if (props.list) return <ListCardsDisplay {...props} list={props.list} />;
  return <LoadMoreCardsDisplay {...props} />;
}

/** A server list as cards: endless on a phone, a page with Previous and Next on desktop. */
function ListCardsDisplay<T>(props: DataViewProps<T> & { list: ServerList<T> }) {
  const { t } = useI18n();
  const { list, rowKey } = props;
  const card = useCard(props);
  const { page, pageSize, totalRowCount, onPageChange, loading } = list.tableProps;
  const pages = Math.max(1, Math.ceil(totalRowCount / pageSize));
  const emptyMessage = props.emptyMessage ?? t("dataView.empty", "Nothing to show.");
  return (
    <>
      <MobileCardList
        rows={list.mobile.rows}
        rowKey={rowKey}
        renderCard={card}
        emptyMessage={emptyMessage}
        emptyAction={props.emptyAction}
        infiniteScroll
        hasMore={list.mobile.hasMore}
        onLoadMore={list.mobile.loadMore}
        loading={list.mobile.loading}
        error={list.mobile.error ? list.mobile.error.message || t("dataView.loadFailed", "Could not load this list.") : null}
        onRetry={list.mobile.retry}
        {...props.cards}
      />
      <div className="hidden flex-col gap-3 md:flex md:min-h-0 md:flex-1 md:overflow-y-auto">
        {list.rows.length === 0 ? (
          <EmptyLine>{loading ? (props.loadingMessage ?? t("dataView.loading", "Loading...")) : emptyMessage}</EmptyLine>
        ) : (
          <div className={props.cardGridClassName ?? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
            {list.rows.map((row) => (
              <div key={rowKey(row)} className="min-w-0">
                {card(row)}
              </div>
            ))}
          </div>
        )}
        {pages > 1 ? (
          <div className="flex items-center justify-end gap-3 text-sm text-muted-foreground">
            <Button variant="outline" size="sm" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
              {t("dataView.previous", "Previous")}
            </Button>
            <span>{t("dataView.pageOf", "Page {page} of {pages}", { page: String(page + 1), pages: String(pages) })}</span>
            <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => onPageChange(page + 1)}>
              {t("dataView.next", "Next")}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** Rows in hand, or read through `fetchPage`, as cards with Load more. */
function LoadMoreCardsDisplay<T>(props: DataViewProps<T>) {
  const { t } = useI18n();
  const { rowKey } = props;
  const card = useCard(props);
  const list = useRowSource(props, null, 25);
  if (!list.loading && !list.error && list.rows.length === 0) {
    return <EmptyLine>{props.emptyMessage ?? t("dataView.empty", "Nothing to show.")}</EmptyLine>;
  }
  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1 md:overflow-y-auto">
      <div className={props.cardGridClassName ?? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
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

/** The given groups, or each `by` key of `rows` in first-seen order. */
function groupsOf<T>(given: DataViewGroup[] | undefined, rows: T[] | undefined, by: ((row: T) => string) | undefined) {
  if (given) return given;
  if (!rows || !by) return [];
  return [...new Set(rows.map(by))].map((key): DataViewGroup => ({ key, title: key }));
}

/** The boxes or columns: the caller's, or each `groupBy` key of `rows` in first-seen order. */
function useGroups<T>({ groups, rows, groupBy }: DataViewProps<T>): DataViewGroup[] {
  return useMemo(() => groupsOf(groups, rows, groupBy), [groups, rows, groupBy]);
}

/** The kanban swimlanes: the caller's, or each `subgroupBy` key of `rows`; empty means no lanes. */
function useSubgroups<T>({ subgroups, rows, subgroupBy }: DataViewProps<T>): DataViewGroup[] {
  return useMemo(() => groupsOf(subgroups, rows, subgroupBy), [subgroups, rows, subgroupBy]);
}

/**
 * One group's rows (or, with `group` null, all of them), `pageSize` at a time:
 * read through `fetchPage` under the list's key plus the group's (and the
 * swimlane's, for a board cell), or sliced from `rows` in hand.
 */
function useRowSource<T>(
  props: DataViewProps<T>,
  group: DataViewGroup | null,
  pageSize: number,
  subgroup: DataViewGroup | null = null,
): InfiniteList<T> {
  const { queryKey = ["dataView"], fetchPage, rows, groupBy, subgroupBy } = props;
  const [shown, setShown] = useState(pageSize);
  const fetched = useInfiniteList<T, string>({
    queryKey: [
      ...queryKey,
      group ? "dataView:group" : "dataView:cards",
      group?.key ?? null,
      // Only a cell adds its lane, so a board without lanes keeps its old keys.
      ...(subgroup ? [subgroup.key] : []),
    ],
    enabled: Boolean(fetchPage),
    fetchPage: async ({ pageParam, signal }) => {
      const page = await fetchPage!(pageSize, pageParam, group, signal, subgroup);
      return { items: page.items, nextPageParam: page.items.length ? page.nextCursor : null };
    },
  });
  const inGroup = useMemo(
    () =>
      (rows ?? []).filter(
        (row) =>
          (!group || !groupBy || groupBy(row) === group.key) &&
          // A lane without `subgroupBy` can't place a row in hand, so it holds none rather than every row.
          (!subgroup || (subgroupBy !== undefined && subgroupBy(row) === subgroup.key)),
      ),
    [rows, group, groupBy, subgroup, subgroupBy],
  );
  if (fetchPage) return fetched;
  return {
    rows: inGroup.slice(0, shown),
    loading: Boolean(props.loading),
    hasMore: inGroup.length > shown,
    loadMore: () => setShown((count) => count + pageSize),
    error: null,
    retry: () => undefined,
  };
}

/** One box per group, each its own small table (cards on a phone) with Load more. */
function GroupedDisplay<T>(props: DataViewProps<T>) {
  const { t } = useI18n();
  const groups = useGroups(props);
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

const KANBAN_ROW = "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:snap-none md:px-0";

/**
 * Columns side by side, one per group, scrolled sideways; each reads its rows
 * with Load more. With swimlanes, one collapsible lane per subgroup, each its
 * own row of the same columns.
 */
function KanbanDisplay<T>(props: DataViewProps<T>) {
  const groups = useGroups(props);
  const lanes = useSubgroups(props);
  if (!props.subgroups && !props.subgroupBy) {
    return (
      <div className={cn(KANBAN_ROW, "md:min-h-0 md:flex-1")}>
        {groups.map((group) => (
          <KanbanColumn key={group.key} {...props} group={group} />
        ))}
        {props.groupsFooter}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1">
      {lanes.map((lane) => (
        <KanbanLane key={lane.key} {...props} groups={groups} lane={lane} />
      ))}
      {lanes.length === 0 ? (
        <EmptyLine>{props.loading ? <LoadingText message={props.loadingMessage} /> : (props.emptyMessage ?? <EmptyText />)}</EmptyLine>
      ) : null}
      {props.groupsFooter}
    </div>
  );
}

/** The view's "Nothing to show." line, translated. */
function EmptyText() {
  const { t } = useI18n();
  return <>{t("dataView.empty", "Nothing to show.")}</>;
}

/** The caller's loading line, or "Loading..." translated. */
function LoadingText({ message }: { message?: ReactNode }) {
  const { t } = useI18n();
  return <>{message ?? t("dataView.loading", "Loading...")}</>;
}

/** One swimlane: its collapsible heading over a sideways row of the board's columns, each holding this lane's rows. */
function KanbanLane<T>(props: DataViewProps<T> & { groups: DataViewGroup[]; lane: DataViewGroup }) {
  const { groups, lane } = props;
  const [open, setOpen] = useState(true);
  return (
    <section className="flex shrink-0 flex-col gap-2" data-lane={lane.key}>
      <GroupHeading group={lane} count={null} more={false} open={open} onToggle={() => setOpen((value) => !value)} />
      {/* Hidden, not unmounted, so a collapsed lane keeps each cell's Load more. */}
      <div className={cn(KANBAN_ROW, !open && "hidden")}>
        {groups.map((group) => (
          <KanbanColumn key={group.key} {...props} group={group} subgroup={lane} />
        ))}
      </div>
    </section>
  );
}

interface GroupListProps<T> extends DataViewProps<T> {
  group: DataViewGroup;
  /** The swimlane, for a kanban cell. */
  subgroup?: DataViewGroup;
}

/** A group's rows (a board cell's, with `subgroup`), `groupPageSize` (5) at a time. */
function useGroupRows<T>(props: GroupListProps<T>) {
  return useRowSource(props, props.group, props.groupPageSize ?? 5, props.subgroup ?? null);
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
  const { group, columns, rowKey, hideWhenEmpty, onSettled } = props;
  const onOpen = openableOnly(props.onOpen ?? props.onRowClick, props.canOpen);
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
function MoreButton<T>({ list }: { list: InfiniteList<T> }) {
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
