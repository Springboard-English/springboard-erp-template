import { useMemo, useRef, type DependencyList } from "react";

import type { ServerList } from "./useServerList";

/**
 * A server list whose rows are reshaped for display, with the table's page and
 * the phone's cards put through the same `transform` (map, sort, add a key).
 * Pass the result to `DataView` as `list` instead of mapping both copies by
 * hand. `firstIndex` is the list position of the first row (the table's page
 * offset; 0 for the phone), for numbered rows. `transform` may be a fresh
 * closure; it reruns only when the rows or `deps` change.
 */
export default function useMappedServerList<T, U>(
    list: ServerList<T>,
    transform: (rows: T[], firstIndex: number) => U[],
    deps: DependencyList = [],
): ServerList<U> {
    // Latest closure, so a caller need not memoise it; `deps` says when its output changes.
    const latest = useRef(transform);
    latest.current = transform;

    const rows = useMemo(
        () => latest.current(list.rows, list.page * list.pageSize),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller's deps stand in for the closure
        [list.rows, list.page, list.pageSize, ...deps],
    );
    const mobileRows = useMemo(
        () => latest.current(list.mobile.rows, 0),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller's deps stand in for the closure
        [list.mobile.rows, ...deps],
    );
    const mobile = useMemo(() => ({ ...list.mobile, rows: mobileRows }), [list.mobile, mobileRows]);
    return useMemo(() => ({ ...list, rows, mobile }), [list, rows, mobile]);
}
