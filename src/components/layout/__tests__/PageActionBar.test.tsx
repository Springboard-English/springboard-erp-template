import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DetailBreadcrumbs, DetailHeader, DetailHeaderActions, DetailView } from "../DetailLayout";
import PageActionBar, { fitPageActions } from "../PageActionBar";
import PageHeader from "../PageHeader";

describe("fitPageActions", () => {
    it("shows every button, and no menu, when they all fit", () => {
        expect(fitPageActions([100, 100], [false, false], 36, false, 208)).toEqual([true, true]);
    });

    it("moves buttons into the menu from the end, keeping room for the menu", () => {
        // 100 + 8 + 100 + 8 + 36 = 252 does not fit in 250; 100 + 8 + 36 does
        expect(fitPageActions([100, 100, 100], [false, false, false], 36, false, 250)).toEqual([true, false, false]);
    });

    it("keeps the main action until every other button has moved", () => {
        expect(fitPageActions([100, 100, 100], [true, false, false], 36, false, 150)).toEqual([true, false, false]);
        expect(fitPageActions([100, 100, 100], [false, false, true], 36, false, 150)).toEqual([false, false, true]);
    });

    it("keeps the menu's room when an action always lives there", () => {
        expect(fitPageActions([100, 100], [false, false], 36, true, 208)).toEqual([true, false]);
    });
});

describe("PageActionBar", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    /** Lays every element out at 300px, or 0px once capped there, and hands back the resize callbacks. */
    function stubLayout(): (() => void)[] {
        const resized: (() => void)[] = [];
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(callback: () => void) {
                    resized.push(callback);
                }
                observe() {}
                disconnect() {}
            },
        );
        vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
            return { width: this.style.maxWidth === "0px" ? 0 : 300 } as DOMRect;
        });
        return resized;
    }

    it("stays at 0px when it has no buttons, instead of growing back on every resize", () => {
        const resized = stubLayout();
        const { container } = render(
            <MemoryRouter>
                <PageHeader title="Draft" actions={<PageActionBar actions={[]} />} />
            </MemoryRouter>,
        );
        const bar = container.querySelector<HTMLElement>("[data-page-action-bar]")!;
        expect(bar.style.maxWidth).toBe("0px");
        act(() => resized.forEach((callback) => callback()));
        expect(bar.style.maxWidth).toBe("0px");
    });

    it("keeps room for the menu when only a section's items are in it", () => {
        stubLayout();
        const { container } = render(
            <MemoryRouter>
                <DetailView>
                    <DetailHeader
                        breadcrumbs={<DetailBreadcrumbs items={[]} current="CA27-34" />}
                        actions={<PageActionBar className="page-bar" actions={[]} />}
                    />
                    <DetailHeaderActions>
                        <PageActionBar actions={[{ id: "delete", label: "Delete", destructive: true, onSelect: () => undefined }]} />
                    </DetailHeaderActions>
                </DetailView>
            </MemoryRouter>,
        );
        expect(screen.getAllByRole("button", { name: "More actions" })).toHaveLength(1);
        expect(container.querySelector<HTMLElement>(".page-bar")!.style.maxWidth).toBe("300px");
    });

    it("draws its buttons, with the destructive and overflow ones behind the menu", () => {
        const { container } = render(
            <MemoryRouter>
                <PageHeader
                    title="Results"
                    actions={
                        <PageActionBar
                            actions={[
                                { id: "runs", label: "All Runs", to: "/runs" },
                                { id: "export", label: "Export", onSelect: () => undefined },
                                { id: "regrade", label: "Regrade", overflow: true, onSelect: () => undefined },
                                { id: "delete", label: "Delete", destructive: true, onSelect: () => undefined },
                            ]}
                        />
                    }
                />
            </MemoryRouter>,
        );
        expect(screen.getByRole("link", { name: "All Runs" }).getAttribute("href")).toBe("/runs");
        expect(screen.getByRole("button", { name: "Export" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "More actions" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
        expect(container.querySelector("[data-page-header] [data-page-action-bar]")).not.toBeNull();
    });
});
