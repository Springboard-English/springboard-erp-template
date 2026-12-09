import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserNotification } from "../../api_calls/notifications";

const { fetchMock, liveState } = vi.hoisted(() => ({
    fetchMock: vi.fn(),
    liveState: { topic: null as string | null, onEvent: null as null | ((event: unknown) => void) },
}));

vi.mock("../AuthContext", () => ({
    useAuth: () => ({ isAuthenticated: true, user: { sub: "u-1", name: "U", username: "u", account_type: "employee" } }),
}));
vi.mock("../LiveEventsContext", () => ({
    useLiveEvent: (topic: string | null, onEvent: (event: unknown) => void) => {
        liveState.topic = topic;
        liveState.onEvent = onEvent;
        return Boolean(topic);
    },
}));
vi.mock("@/context/I18nContext", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../api_calls/notifications", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../api_calls/notifications")>()),
    fetchUserNotifications: fetchMock,
    markNotificationRead: vi.fn(),
}));

import { arrivedNotices, nextWindowChangeMs, NotificationProvider } from "../NotificationContext";

function notice(key: string, extra: Partial<UserNotification> = {}): UserNotification {
    return {
        appsheet_key: key,
        users_notification_key: `un-${key}`,
        title: `Notice ${key}`,
        description: null,
        priority: "INFORMATIVE",
        affected_area: null,
        start_time: null,
        end_time: null,
        created_at: "2026-12-01T00:00:00Z",
        sender_key: null,
        read_status: false,
        read_at: null,
        ...extra,
    };
}

const NOW = Date.parse("2026-12-03T00:00:00Z");

describe("arrivedNotices", () => {
    it("takes unseen, active, unread notices and leaves immediate ones to their dialog", () => {
        const list = [
            notice("seen"),
            notice("new"),
            notice("read", { read_status: true }),
            notice("later", { start_time: "2026-12-04T00:00:00Z" }),
            notice("dialog", { priority: "IMMEDIATE" }),
        ];
        expect(arrivedNotices(list, new Set(["seen"]), NOW).map((n) => n.appsheet_key)).toEqual(["new"]);
    });
});

describe("nextWindowChangeMs", () => {
    it("is the nearest future start or end, or null", () => {
        const list = [
            notice("a", { start_time: "2026-12-03T00:00:10Z" }),
            notice("b", { end_time: "2026-12-03T00:00:05Z" }),
            notice("c", { start_time: "2026-12-02T00:00:00Z" }),
        ];
        expect(nextWindowChangeMs(list, NOW)).toBe(5_000);
        expect(nextWindowChangeMs([notice("d")], NOW)).toBeNull();
    });
});

describe("NotificationProvider", () => {
    beforeEach(() => {
        fetchMock.mockReset();
        liveState.topic = null;
        liveState.onEvent = null;
    });
    afterEach(() => vi.useRealTimers());

    it("hears its own topic, refetches on an event and toasts only what arrived", async () => {
        fetchMock.mockResolvedValueOnce([notice("old")]);
        render(
            <NotificationProvider>
                <div />
            </NotificationProvider>,
        );
        await act(async () => {});
        expect(liveState.topic).toBe("notification:u-1");
        // Opening the app toasts nothing it already held.
        expect(screen.queryByTestId("notification-toast")).toBeNull();

        fetchMock.mockResolvedValueOnce([notice("fresh", { description: "Read me" }), notice("old")]);
        await act(async () => {
            liveState.onEvent?.({ type: "status", topic: "notification:u-1", status: "new" });
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const toasts = screen.getAllByTestId("notification-toast");
        expect(toasts).toHaveLength(1);
        expect(toasts[0].textContent).toContain("Notice fresh");
        expect(toasts[0].textContent).toContain("Read me");

        // The same list again (a `read` elsewhere, a resync) adds no toast.
        fetchMock.mockResolvedValueOnce([notice("fresh"), notice("old")]);
        await act(async () => {
            liveState.onEvent?.({ type: "resync" });
        });
        expect(screen.getAllByTestId("notification-toast")).toHaveLength(1);
    });

    it("fetches again after the running fetch when an event lands mid-fetch", async () => {
        let release: (list: UserNotification[]) => void = () => {};
        fetchMock.mockImplementationOnce(() => new Promise<UserNotification[]>((resolve) => (release = resolve)));
        render(
            <NotificationProvider>
                <div />
            </NotificationProvider>,
        );
        // The stream's `ready` and a notice both arrive before the first fetch returns.
        fetchMock.mockResolvedValueOnce([notice("fresh"), notice("old")]);
        await act(async () => {
            liveState.onEvent?.({ type: "ready" });
            liveState.onEvent?.({ type: "status", topic: "notification:u-1", status: "new" });
        });
        await act(async () => {
            release([notice("old")]);
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(screen.getAllByTestId("notification-toast")[0].textContent).toContain("Notice fresh");
    });

    it("closes a toast on its button and leaves the notice in the centre", async () => {
        fetchMock.mockResolvedValueOnce([]);
        render(
            <NotificationProvider>
                <div />
            </NotificationProvider>,
        );
        await act(async () => {});
        fetchMock.mockResolvedValueOnce([notice("fresh")]);
        await act(async () => {
            liveState.onEvent?.({ type: "status", topic: "notification:u-1", status: "new" });
        });
        await act(async () => {
            screen.getByLabelText("notification.closeToast").click();
        });
        expect(screen.queryByTestId("notification-toast")).toBeNull();
    });

    it("draws no toasts when the app turns them off", async () => {
        fetchMock.mockResolvedValueOnce([]);
        render(
            <NotificationProvider toasts={false}>
                <div />
            </NotificationProvider>,
        );
        await act(async () => {});
        fetchMock.mockResolvedValueOnce([notice("fresh")]);
        await act(async () => {
            liveState.onEvent?.({ type: "status", topic: "notification:u-1", status: "new" });
        });
        expect(screen.queryByTestId("notification-toast")).toBeNull();
    });
});
