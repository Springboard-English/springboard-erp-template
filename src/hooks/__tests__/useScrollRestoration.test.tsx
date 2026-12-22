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
        window.history.replaceState(null, "");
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

    /** The harness on `/list`, the second entry: the first gets React Router's shared `"default"` key. */
    function renderOnList() {
        let navigate: NavigateFunction = () => undefined;
        const { getByTestId } = render(
            <MemoryRouter initialEntries={["/start", "/list"]} initialIndex={1}>
                <Harness onNavigate={(n) => (navigate = n)} />
            </MemoryRouter>,
        );
        return { main: getByTestId("main"), navigate: (to: string | number) => navigate(to as string) };
    }

    it("opens a new page at the top and puts Back where it was left", async () => {
        const { main, navigate } = renderOnList();

        top = 640;
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        await act(async () => navigate("/item"));
        expect(top).toBe(0);

        await act(async () => navigate(-1));
        expect(top).toBe(640);
    });

    it("carries the scroll across a query-only change", async () => {
        const { main, navigate } = renderOnList();
        top = 300;
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        await act(async () => navigate("/list?q=x"));
        expect(top).toBe(300);
        await act(async () => navigate("/item"));
        await act(async () => navigate(-1));
        expect(top).toBe(300);
    });

    it("gives a fresh load an entry key of its own", async () => {
        let navigate: NavigateFunction = () => undefined;
        const { getByTestId } = render(
            <MemoryRouter initialEntries={["/list"]}>
                <Harness onNavigate={(n) => (navigate = n)} />
            </MemoryRouter>,
        );
        top = 500;
        act(() => {
            getByTestId("main").dispatchEvent(new Event("scroll"));
        });
        expect(readScrollPositions("main").default).toBeUndefined();
        expect(Object.values(readScrollPositions("main"))).toEqual([500]);
        await act(async () => navigate("/item"));
        await act(async () => navigate(-1));
        expect(top).toBe(500);
    });

    it("keeps each same-path entry's own position on Back", async () => {
        const { main, navigate } = renderOnList();
        await act(async () => navigate("/list?q=a"));
        top = 100;
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        await act(async () => navigate("/list?q=b"));
        top = 900;
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        await act(async () => navigate(-1));
        const positions = readScrollPositions("main");
        expect(Object.values(positions)).toContain(100);
        expect(Object.values(positions)).toContain(900);
    });

    it("does not file a restore's short scrolls as the entry's position", async () => {
        const { main, navigate } = renderOnList();
        top = 2000;
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        await act(async () => navigate("/item"));
        // Rows not in yet: the list can only scroll to 300, and frames wait.
        const frames: FrameRequestCallback[] = [];
        vi.mocked(window.requestAnimationFrame).mockImplementation((callback) => {
            frames.push(callback);
            return frames.length;
        });
        HTMLElement.prototype.scrollTo = function scrollTo(options?: ScrollToOptions | number) {
            top = Math.min(typeof options === "number" ? options : (options?.top ?? 0), 300);
        } as HTMLElement["scrollTo"];
        await act(async () => navigate(-1));
        expect(top).toBe(300);
        act(() => {
            main.dispatchEvent(new Event("scroll"));
        });
        expect(Object.values(readScrollPositions("main"))).toContain(2000);
    });
});

