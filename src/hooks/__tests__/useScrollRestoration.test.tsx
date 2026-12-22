import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    MAX_SCROLL_ENTRIES,
    readScrollPositions,
    useScrollRestoration,
    withScrollPosition,
} from "../useScrollRestoration";

describe("withScrollPosition", () => {
    it("moves a re-kept entry to the newest place", () => {
        expect(Object.keys(withScrollPosition({ a: 1, b: 2 }, "a", 5))).toEqual(["b", "a"]);
    });

    it("drops the oldest entries past the cap", () => {
        let positions: Record<string, number> = {};
        for (let i = 0; i < MAX_SCROLL_ENTRIES + 5; i++) positions = withScrollPosition(positions, `k${i}`, i);
        expect(Object.keys(positions)).toHaveLength(MAX_SCROLL_ENTRIES);
        expect(positions.k0).toBeUndefined();
    });
});

describe("readScrollPositions", () => {
    afterEach(() => sessionStorage.clear());

    it("ignores junk in storage", () => {
        sessionStorage.setItem("scroll_positions:main", "[1,2]");
        expect(readScrollPositions("main")).toEqual({});
        sessionStorage.setItem("scroll_positions:main", '{"a":3,"b":"x"}');
        expect(readScrollPositions("main")).toEqual({ a: 3 });
    });
});

/** A scrolled element under the hook, which hands its navigate out to the test. */
function Harness({ onNavigate }: { onNavigate: (navigate: NavigateFunction) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useScrollRestoration(ref, "main");
    onNavigate(useNavigate());
    return <div ref={ref} data-testid="main" />;
}

describe("useScrollRestoration", () => {
    let top = 0;
    beforeEach(() => {
        sessionStorage.clear();
        top = 0;
        // jsdom lays nothing out, so the element scrolls wherever it is told.
        Object.defineProperty(HTMLElement.prototype, "scrollTop", {
            configurable: true,
            get: () => top,
            set: (value: number) => {
                top = value;
            },
        });
        HTMLElement.prototype.scrollTo = function scrollTo(options?: ScrollToOptions | number) {
            top = typeof options === "number" ? options : (options?.top ?? 0);
        } as HTMLElement["scrollTo"];
        vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
            callback(0);
            return 1;
        });
    });
    afterEach(() => vi.restoreAllMocks());

    it("opens a new page at the top and puts Back where it was left", async () => {
        let navigate: NavigateFunction = () => undefined;
        const { getByTestId } = render(
            <MemoryRouter initialEntries={["/list"]}>
                <Harness onNavigate={(n) => (navigate = n)} />
            </MemoryRouter>,
        );
        const main = getByTestId("main");

        top = 640;
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        await act(async () => navigate("/item"));
        expect(top).toBe(0);

        await act(async () => navigate(-1));
        expect(top).toBe(640);
    });
});
