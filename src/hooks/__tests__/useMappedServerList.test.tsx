import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import useMappedServerList from "../useMappedServerList";
import type { ServerList } from "../useServerList";

function list(rows: number[], mobileRows: number[]): ServerList<number> {
    return {
        rows,
        error: null,
        isLoading: false,
        isFetching: false,
        refetch: () => undefined,
        page: 0,
        pageSize: 25 as ServerList<number>["pageSize"],
        resetPage: () => undefined,
        tableProps: {
            paginationMode: "server",
            page: 0,
            pageSize: 25,
            totalRowCount: rows.length,
            loading: false,
            onPageChange: () => undefined,
            onPageSizeChange: () => undefined,
        },
        mobile: { rows: mobileRows, loading: false, hasMore: false, loadMore: () => undefined, error: null, retry: () => undefined },
    };
}

describe("useMappedServerList", () => {
    it("puts the table page and the phone cards through the same transform", () => {
        const { result } = renderHook(() =>
            useMappedServerList(list([2, 1], [2, 1, 4, 3]), (rows) => [...rows].sort().map((n) => `#${n}`)),
        );
        expect(result.current.rows).toEqual(["#1", "#2"]);
        expect(result.current.mobile.rows).toEqual(["#1", "#2", "#3", "#4"]);
        expect(result.current.tableProps.totalRowCount).toBe(2);
    });

    it("tells the transform where each copy starts: the table at its page offset, the phone at 0", () => {
        const source = { ...list([7], [5, 6, 7]), page: 2 };
        const { result } = renderHook(() => useMappedServerList(source, (rows, first) => rows.map((_, i) => first + i)));
        expect(result.current.rows).toEqual([50]);
        expect(result.current.mobile.rows).toEqual([0, 1, 2]);
    });

    it("keeps the rows the same arrays while the input and deps are unchanged", () => {
        const source = list([1], [1]);
        const transform = vi.fn((rows: number[]) => rows.map(String));
        const { result, rerender } = renderHook(({ dep }) => useMappedServerList(source, (rows) => transform(rows), [dep]), {
            initialProps: { dep: "a" },
        });
        const before = result.current;
        rerender({ dep: "a" });
        expect(result.current).toBe(before);
        expect(transform).toHaveBeenCalledTimes(2);
        rerender({ dep: "b" });
        expect(result.current.rows).not.toBe(before.rows);
    });
});
