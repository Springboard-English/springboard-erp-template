import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import DataView, { DataViewSwitch, type DataViewFetchPage, type DataViewGroup } from "../DataView";
import { I18nProvider } from "@/context/I18nContext";

type Row = { key: string; name: string };

const columns = [{ id: "name", header: "Name", render: (row: Row) => row.name }];

/** Rows `<group>-1` … `<group>-<count>`, served `size` at a time behind numeric cursors. */
function fetcher(counts: Record<string, number>): DataViewFetchPage<Row> {
    return async (size, cursor, group) => {
        const total = counts[group?.key ?? "all"] ?? 0;
        const start = cursor ? Number(cursor) : 0;
        const end = Math.min(start + size, total);
        const items = Array.from({ length: end - start }, (_, index) => {
            const name = `${group?.key ?? "all"}-${start + index + 1}`;
            return { key: name, name };
        });
        return { items, nextCursor: end < total ? String(end) : null };
    };
}

/** Renders a view inside the providers it needs. */
function renderView(ui: React.ReactElement) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <I18nProvider>{ui}</I18nProvider>
        </QueryClientProvider>,
    );
}

/** The names in a box's desktop table; the phone cards beside it are hidden by CSS jsdom does not apply. */
function tableNames(box: HTMLElement) {
    return within(within(box).getByRole("table")).queryAllByText(/^[a-z]-\d+$/);
}

const groups: DataViewGroup[] = [
    { key: "a", title: "Group A" },
    { key: "b", title: "Group B" },
    { key: "c", title: "Group C" },
];

describe("DataView grouped", () => {
    it("reads five rows per box, loads more on demand and hides an empty box", async () => {
        renderView(
            <DataView
                display="grouped"
                columns={columns}
                rowKey={(row) => row.key}
                queryKey={["test-grouped"]}
                fetchPage={fetcher({ a: 7, b: 2, c: 0 })}
                groups={groups}
            />,
        );
        const boxA = await waitFor(() => {
            const box = document.querySelector<HTMLElement>('[data-group="a"]');
            expect(box).not.toBeNull();
            expect(tableNames(box!)).toHaveLength(5);
            return box!;
        });
        expect(within(boxA).getByText("5+")).toBeTruthy();
        await waitFor(() => expect(document.querySelector('[data-group="c"]')).toBeNull());
        expect(document.querySelector('[data-group="b"]')).not.toBeNull();

        fireEvent.click(within(boxA).getByRole("button", { name: "Load more" }));
        await waitFor(() => expect(tableNames(boxA)).toHaveLength(7));
        expect(within(boxA).queryByRole("button", { name: "Load more" })).toBeNull();
    });

    it("says the list is empty when every box is", async () => {
        renderView(
            <DataView
                display="grouped"
                columns={columns}
                rowKey={(row) => row.key}
                queryKey={["test-grouped-empty"]}
                fetchPage={fetcher({})}
                groups={groups}
                emptyMessage="No classes match."
            />,
        );
        expect(await screen.findByText("No classes match.")).toBeTruthy();
    });
});

describe("DataView kanban", () => {
    it("keeps an empty column and opens a card", async () => {
        const onOpen = vi.fn();
        renderView(
            <DataView
                display="kanban"
                columns={columns}
                rowKey={(row) => row.key}
                queryKey={["test-kanban"]}
                fetchPage={fetcher({ a: 1, b: 0, c: 0 })}
                groups={groups}
                onOpen={onOpen}
            />,
        );
        fireEvent.click(await screen.findByText("a-1"));
        expect(onOpen).toHaveBeenCalledWith({ key: "a-1", name: "a-1" });
        fireEvent.click(screen.getByRole("button", { name: "Details a-1" }));
        expect(onOpen).toHaveBeenCalledTimes(2);
        expect(document.querySelectorAll("[data-group]")).toHaveLength(3);
        expect(await screen.findAllByText("Nothing here yet.")).toHaveLength(2);
    });
});

describe("DataView kanban swimlanes", () => {
    it("reads each cell with its column and lane, and collapses a lane", async () => {
        const calls: string[] = [];
        const fetchPage: DataViewFetchPage<Row> = async (_size, _cursor, group, _signal, subgroup) => {
            const name = `${group?.key}${subgroup?.key}-1`;
            calls.push(`${group?.key}/${subgroup?.key}`);
            return { items: group?.key === "a" ? [{ key: name, name }] : [], nextCursor: null };
        };
        renderView(
            <DataView
                display="kanban"
                columns={columns}
                rowKey={(row) => row.key}
                queryKey={["test-kanban-lanes"]}
                fetchPage={fetchPage}
                groups={groups.slice(0, 2)}
                subgroups={[
                    { key: "x", title: "Lane X" },
                    { key: "y", title: "Lane Y" },
                ]}
            />,
        );
        expect(await screen.findByText("ax-1")).toBeTruthy();
        expect(await screen.findByText("ay-1")).toBeTruthy();
        expect([...calls].sort()).toEqual(["a/x", "a/y", "b/x", "b/y"]);
        const laneX = document.querySelector<HTMLElement>('[data-lane="x"]')!;
        expect(laneX.querySelectorAll("[data-group]")).toHaveLength(2);

        // Collapsed, the lane's columns stay mounted (keeping their Load more) but hidden.
        fireEvent.click(within(laneX).getByRole("button", { name: /Lane X/ }));
        expect(screen.getByText("ax-1").closest(".hidden")).not.toBeNull();
        expect(screen.getByText("ay-1").closest(".hidden")).toBeNull();
        fireEvent.click(within(laneX).getByRole("button", { name: /Lane X/ }));
        expect(screen.getByText("ax-1").closest(".hidden")).toBeNull();
        expect(calls).toHaveLength(4);
    });

    it("shows the loading line while derived lanes have no rows yet", async () => {
        renderView(
            <DataView
                display="kanban"
                columns={columns}
                rowKey={(row) => row.key}
                rows={[]}
                loading
                loadingMessage="Pending"
                groupBy={(row) => row.name}
                subgroupBy={(row) => row.key}
            />,
        );
        expect(await screen.findByText("Pending")).toBeTruthy();
    });

    it("puts no row in hand into a lane without subgroupBy", async () => {
        renderView(
            <DataView
                display="kanban"
                columns={columns}
                rowKey={(row) => row.key}
                rows={[{ key: "1", name: "Only once" }]}
                groups={[{ key: "a", title: "A" }]}
                groupBy={() => "a"}
                subgroups={[
                    { key: "x", title: "X" },
                    { key: "y", title: "Y" },
                ]}
            />,
        );
        expect(await screen.findAllByText("Nothing here yet.")).toHaveLength(2);
        expect(screen.queryByText("Only once")).toBeNull();
    });

    it("splits rows in hand by groupBy and subgroupBy", async () => {
        type Topic = Row & { topic: string; sub: string };
        const rows: Topic[] = [
            { key: "1", name: "Algebra basics", topic: "Maths", sub: "Easy" },
            { key: "2", name: "Calculus", topic: "Maths", sub: "Hard" },
            { key: "3", name: "Phonics", topic: "English", sub: "Easy" },
        ];
        renderView(
            <DataView
                display="kanban"
                columns={columns}
                rowKey={(row) => row.key}
                rows={rows}
                groupBy={(row) => row.topic}
                subgroupBy={(row) => row.sub}
            />,
        );
        const easy = await waitFor(() => document.querySelector<HTMLElement>('[data-lane="Easy"]')!);
        const hard = document.querySelector<HTMLElement>('[data-lane="Hard"]')!;
        expect(within(easy).getByText("Algebra basics")).toBeTruthy();
        expect(within(easy).getByText("Phonics")).toBeTruthy();
        expect(within(hard).getByText("Calculus")).toBeTruthy();
        expect(within(hard).queryByText("Phonics")).toBeNull();
        expect(within(hard).getAllByText("Nothing here yet.")).toHaveLength(1);
    });
});

describe("DataView canOpen", () => {
    it("draws a row that can't open as a plain card", async () => {
        const onOpen = vi.fn();
        renderView(
            <DataView
                display="cards"
                columns={columns}
                rowKey={(row) => row.key}
                rows={[{ key: "a", name: "Open me" }, { key: "b", name: "Draft" }]}
                onOpen={onOpen}
                canOpen={(row) => row.key === "a"}
            />,
        );
        expect(await screen.findByRole("button", { name: "Details Open me" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Draft/ })).toBeNull();
        fireEvent.click(screen.getByText("Draft"));
        expect(onOpen).not.toHaveBeenCalled();
    });
});

describe("DataView canOpen in a table", () => {
    it("skips a row click on a row that can't open", async () => {
        const onOpen = vi.fn();
        renderView(
            <DataView
                columns={columns}
                rowKey={(row) => row.key}
                rows={[{ key: "a", name: "Open me" }, { key: "b", name: "Draft" }]}
                onOpen={onOpen}
                canOpen={(row) => row.key === "a"}
                phone="none"
            />,
        );
        fireEvent.click((await screen.findAllByText("Draft"))[0]);
        expect(onOpen).not.toHaveBeenCalled();
        fireEvent.click(screen.getAllByText("Open me")[0]);
        expect(onOpen).toHaveBeenCalledWith({ key: "a", name: "Open me" });
    });
});

describe("DataViewSwitch", () => {
    it("offers only the given displays and reports a pick", () => {
        const onChange = vi.fn();
        renderView(<DataViewSwitch value="table" onChange={onChange} options={["table", "kanban"]} />);
        const radios = screen.getAllByRole("radio");
        expect(radios.map((radio) => radio.getAttribute("title"))).toEqual(["Table", "Board"]);
        fireEvent.click(radios[1]);
        expect(onChange).toHaveBeenCalledWith("kanban");
    });
});

describe("DataView table over rows in hand", () => {
    it("pages the rows itself and passes table props through", () => {
        const rows = Array.from({ length: 30 }, (_, index) => ({ key: `r${index}`, name: `row ${index}` }));
        const onOpen = vi.fn();
        renderView(
            <DataView columns={columns} rowKey={(row) => row.key} rows={rows} onOpen={onOpen} emptyMessage="None" />,
        );
        const table = screen.getByRole("table");
        // 25 on the first page, plus the header row.
        expect(within(table).getAllByRole("row")).toHaveLength(26);
        fireEvent.click(within(table).getByText("row 3"));
        expect(onOpen).toHaveBeenCalledWith(rows[3]);
    });

    it("draws nothing for the phone with phone none, and the table alone", () => {
        renderView(<DataView columns={columns} rowKey={(row) => row.key} rows={[{ key: "a", name: "only" }]} phone="none" />);
        expect(screen.getAllByText("only")).toHaveLength(1);
    });
});

describe("DataView grouped over rows in hand", () => {
    it("boxes rows by groupBy and shows five at a time", async () => {
        const rows = [
            ...Array.from({ length: 6 }, (_, index) => ({ key: `x${index}`, name: `x-${index + 1}` })),
            { key: "y0", name: "y-1" },
        ];
        renderView(
            <DataView
                display="grouped"
                columns={columns}
                rowKey={(row) => row.key}
                rows={rows}
                groupBy={(row) => row.name.slice(0, 1)}
            />,
        );
        const boxX = document.querySelector<HTMLElement>('[data-group="x"]')!;
        expect(tableNames(boxX)).toHaveLength(5);
        fireEvent.click(within(boxX).getByRole("button", { name: "Load more" }));
        await waitFor(() => expect(tableNames(boxX)).toHaveLength(6));
        expect(tableNames(document.querySelector<HTMLElement>('[data-group="y"]')!)).toHaveLength(1);
    });
});
