import { useCallback, useEffect, useMemo } from "react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";

import {
    knownRowCount,
    toPageSize,
    type CursorPage,
    type FetchCursorPage,
    type PageSize,
    DEFAULT_PAGE_SIZE,
} from "../utils/cursorPagination";
import {
    FIRST_PAGE,
    moveToPage,
    readCursorTrail,
    writeCursorTrail,
} from "../utils/cursorTrail";
import { usePersistentFilter } from "../utils/viewFilterState";
import type { InfiniteList } from "./useInfiniteList";
import useIsMobile from "./useIsMobile";

// While a page loads there is no data, so a fresh `[]` each render would hand
// callers a new `rows` every time — and any caller syncing it into state
// through an effect loops forever.
const NO_ROWS: never[] = [];

/**
 * One server-paged list: the desktop table and the phone's cards, read through
 * ONE set of page queries. The table shows the page it is on; the phone shows
 * every page up to it, and its Load more is Next. Crossing the breakpoint
 * keeps what was read instead of fetching it again.
 *
 * **It keeps the cursors instead of re-walking them.** An offset read reaches
 * page `p` by fetching and discarding the `p` pages before it, every single
 * time, because the walk lives inside the query function and nothing is
 * remembered between queries. This keeps the cursor each page returned, so Next
 * costs one request and reopening a saved page 3 costs one instead of four.
 *
 * Previous renders instantly either way — the cursor is part of the query key,
 * so the page is still in the cache — but whether it ALSO refetches in the
 * background is the app's `staleTime`, not this hook's doing. lms, erp-crm and
 * erp-ops set 60s and so pay nothing; erp-hrm sets none and will re-request.
 *
 * That works only because `SimpleDataTable`'s footer calls `onPageChange` with
 * `page ± 1` and nothing else — no jump control exists anywhere in the suite, so
 * a trail that can only step forward one page serves every navigation the UI can
 * produce. If a jump control is ever added, this hook has to gain a walk for the
 * unvisited case; it cannot invent a cursor it has never seen.
 */
export interface UseServerListOptions<T> {
    /**
     * The list's invalidation prefix.
     *
     * Slot 0 MUST be the exact resource string every mutation already passes to
     * `invalidateQueries` — nothing in this suite uses `exact: true`, so a key
     * that does not start with it is simply never refetched. Pin whatever else
     * the app pins after it (several lists key on `user?.username` or an
     * `accountType`, and their invalidations name that slot), then the filters.
     *
     * This hook APPENDS the page size and the cursor. It never prepends, and it
     * never reorders what you passed.
     */
    queryKey: readonly unknown[];

    /** The resource's page closure, already bound to its filters. */
    fetchPage: FetchCursorPage<T>;

    /**
     * sessionStorage scope for the page and the page size, so opening a row from
     * page 3 and coming back lands on page 3 — for ONE request, not four.
     *
     * Opt in per view. A table someone navigates away from expecting a reset
     * will be surprised to find it where they left it.
     */
    scope?: string;

    defaultPageSize?: PageSize;

    /**
     * The caller's gate, in full. Real ones in use include `!isMobile`,
     * `!isMobile && Boolean(testKey) && tab === "sessions"`, and permission
     * checks — so this is a predicate the caller computes, not something the
     * hook can work out.
     */
    enabled?: boolean;

    /**
     * Keep the previous page on screen under the skeleton while the next loads.
     *
     * Defaults FALSE because most tables in the suite blank between pages today,
     * and quietly changing that everywhere is a bigger surprise than leaving it.
     * Pass `true` for a new table; it is the better behaviour.
     */
    keepPreviousPage?: boolean;

    /**
     * Fill `mobile` with every page up to the current one on a phone. It reads
     * the same page queries as the table, so it never fetches a page twice;
     * only a page that dropped out of the cache (a restored trail) is read
     * again. Pass `false` for a table with no phone list, such as a detail panel.
     */
    mobile?: boolean;
}

export interface ServerList<T> {
    /**
     * The page's rows, as the fetcher returned them. The hook deliberately does
     * NOT own row identity: several tables synthesise a fallback key, and one
     * app holds edit-mode snapshots keyed by row, so `rowKey` stays the
     * caller's.
     */
    rows: T[];
    /**
     * The error OBJECT, not a message — call sites narrow on `ApiError`, on
     * `.status`, and on a permission-denied predicate.
     */
    error: Error | null;
    isLoading: boolean;
    isFetching: boolean;
    refetch: () => void;

    page: number;
    pageSize: PageSize;
    /** Call from a filter's onChange; the trail restarts at page 1. */
    resetPage: () => void;

    /** Spread onto `SimpleDataTable`, or onto an app's own table wrapper. */
    tableProps: {
        paginationMode: "server";
        page: number;
        pageSize: number;
        totalRowCount: number;
        loading: boolean;
        onPageChange: (page: number) => void;
        onPageSizeChange: (pageSize: number) => void;
    };

    /**
     * The phone's cards: every page up to the current one, from the same
     * queries as `rows`; `loadMore` is Next. Pass to `MobileCardList`.
     */
    mobile: InfiniteList<T>;
}

export default function useServerList<T>({
    queryKey,
    fetchPage,
    scope,
    defaultPageSize = DEFAULT_PAGE_SIZE,
    enabled = true,
    keepPreviousPage = false,
    mobile = true,
}: UseServerListOptions<T>): ServerList<T> {
    // A scope-less list still needs somewhere to hold its trail; `usePersistentFilter`
    // over a per-instance scope keeps it in memory for the mount and no longer.
    const storageScope = scope ?? "";
    const [storedSize, setStoredSize] = usePersistentFilter(
        storageScope,
        "size",
        defaultPageSize as number,
    );
    const [storedTrail, setStoredTrail] = usePersistentFilter(storageScope, "cursors", "");

    const pageSize = toPageSize(storedSize, defaultPageSize);

    // The fingerprint a trail is only valid under. A cursor is minted against
    // one filter set and one page size, and the API refuses one replayed against
    // another — so a trail whose fingerprint no longer matches reads as page 1.
    const filter = useMemo(
        () => JSON.stringify([queryKey, pageSize]),
        [queryKey, pageSize],
    );

    const cursors = readCursorTrail(storedTrail, filter);
    const page = cursors.length - 1;
    const cursor = cursors[page];

    const query = useQuery({
        queryKey: [...queryKey, pageSize, cursor],
        queryFn: ({ signal }) => fetchPage(pageSize, cursor, signal),
        enabled,
        ...(keepPreviousPage ? { placeholderData: keepPreviousData } : {}),
    });

    // The pages before this one, which only the phone's cards show. They share
    // the table's query keys, so after a phone has walked forward they are
    // cache hits; off a phone they stay idle and a restored page 3 costs one
    // request, not three.
    const isMobile = useIsMobile();
    const accumulate = mobile && isMobile;
    const earlier = useQueries({
        queries: cursors.slice(0, page).map((pageCursor) => ({
            queryKey: [...queryKey, pageSize, pageCursor],
            queryFn: ({ signal }: { signal: AbortSignal }) => fetchPage(pageSize, pageCursor, signal),
            enabled: enabled && accumulate,
        })),
        combine: combineEarlierPages<T>,
    });

    const settled = query.isPlaceholderData ? undefined : query.data;
    // An empty page carrying a cursor would otherwise offer Next forever.
    const nextCursor = settled?.items.length ? settled.nextCursor : null;

    // The first page needs no trail, so nothing is stored for it — which also
    // clears a trail left behind by filters that have since changed.
    useEffect(() => {
        if (page === 0 && storedTrail !== "") setStoredTrail("");
    }, [page, storedTrail, setStoredTrail]);

    // A restored page can be gone by the time it is asked for again: rows deleted
    // under it, or a cursor the server no longer accepts. Step back rather than
    // strand the table on an empty page whose only way out is Previous. A 5xx is
    // NOT this — it is transient, and stepping back would hide the retry.
    const status = (query.error as { status?: number } | null)?.status;
    // On the phone an empty page is just the end of the cards, not a page to
    // leave: stepping back would offer Load more onto the same empty page.
    const pageGone =
        page > 0 &&
        ((!accumulate && settled !== undefined && settled.items.length === 0) ||
            (typeof status === "number" && status >= 400 && status < 500));

    useEffect(() => {
        if (!pageGone) return;
        const back = readCursorTrail(storedTrail, filter).slice(0, -1);
        setStoredTrail(back.length > 1 ? writeCursorTrail(filter, back) : "");
    }, [pageGone, storedTrail, filter, setStoredTrail]);

    const onPageChange = useCallback(
        (target: number) => {
            const next = moveToPage(cursors, target, nextCursor);
            if (next === cursors) return;
            setStoredTrail(next.length > 1 ? writeCursorTrail(filter, next) : "");
        },
        [cursors, nextCursor, filter, setStoredTrail],
    );

    const onPageSizeChange = useCallback(
        (next: number) => {
            // A cursor is minted against a page size, so changing it invalidates
            // every cursor already walked.
            setStoredSize(toPageSize(next, defaultPageSize) as number);
            setStoredTrail("");
        },
        [setStoredSize, setStoredTrail, defaultPageSize],
    );

    const resetPage = useCallback(() => setStoredTrail(""), [setStoredTrail]);

    const rows = query.data?.items ?? NO_ROWS;
    const mobileList = usePhoneCards({ query, earlier, settled, hasMore: nextCursor !== null, onNext: () => onPageChange(page + 1) });

    return {
        rows,
        error: query.error,
        isLoading: query.isLoading,
        isFetching: query.isFetching,
        refetch: () => void query.refetch(),
        page,
        pageSize,
        resetPage,
        tableProps: {
            paginationMode: "server",
            page,
            pageSize,
            totalRowCount: knownRowCount(
                page,
                pageSize,
                rows.length,
                // While a page loads, the one before it is known to have had a
                // next — otherwise Next would flicker off mid-fetch.
                nextCursor !== null || query.isPlaceholderData,
            ),
            loading: query.isLoading || query.isPlaceholderData,
            onPageChange,
            onPageSizeChange,
        },
        mobile: mobileList,
    };
}

/** The pages before the current one, folded into what the phone's cards need. */
interface EarlierPages<T> {
    rows: T[];
    loading: boolean;
    failed: { error: Error | null; refetch: () => unknown } | undefined;
}

/**
 * Folds the earlier pages' results. react-query keeps a `combine` result's
 * identity while its inputs are unchanged, so `rows` stays the same array
 * across renders and a caller syncing it into state does not loop.
 */
function combineEarlierPages<T>(
    results: Array<{ data?: CursorPage<T>; isLoading: boolean; error: Error | null; refetch: () => unknown }>,
): EarlierPages<T> {
    return {
        rows: results.length ? results.flatMap((result) => result.data?.items ?? []) : NO_ROWS,
        loading: results.some((result) => result.isLoading),
        failed: results.find((result) => result.error),
    };
}

interface PhoneCardsInput<T> {
    query: { isLoading: boolean; isFetching: boolean; error: Error | null; refetch: () => unknown };
    earlier: EarlierPages<T>;
    settled: CursorPage<T> | undefined;
    hasMore: boolean;
    onNext: () => void;
}

/** The phone's cards: the earlier pages, then the current one once it has settled (never a placeholder). */
function usePhoneCards<T>({ query, earlier, settled, hasMore, onNext }: PhoneCardsInput<T>): InfiniteList<T> {
    const rows = useMemo(() => {
        const current = settled?.items ?? [];
        if (!current.length) return earlier.rows;
        return earlier.rows.length ? [...earlier.rows, ...current] : current;
    }, [earlier.rows, settled]);
    const failed = earlier.failed ?? (query.error ? query : undefined);
    return {
        rows,
        loading: earlier.loading || query.isLoading || (query.isFetching && settled === undefined),
        hasMore,
        loadMore: () => {
            if (!query.isFetching && hasMore) onNext();
        },
        error: failed?.error ?? null,
        retry: () => void failed?.refetch(),
    };
}

export { FIRST_PAGE };
