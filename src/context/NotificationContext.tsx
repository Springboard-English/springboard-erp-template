import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAuth } from "./AuthContext";
import { useLiveEvent } from "./LiveEventsContext";
import NotificationToasts from "../components/notifications/NotificationToasts";
import {
    fetchUserNotifications,
    markNotificationRead,
} from "../api_calls/notifications";
import type { UserNotification } from "../api_calls/notifications";

function isActive(n: UserNotification, now: number = Date.now()): boolean {
    if (n.start_time && new Date(n.start_time).getTime() > now) return false;
    if (n.end_time && new Date(n.end_time).getTime() < now) return false;
    return true;
}

/** Newest first; a notice with no `created_at` sorts last. */
function byNewest(a: UserNotification, b: UserNotification): number {
    return (b.created_at ? Date.parse(b.created_at) : 0) - (a.created_at ? Date.parse(a.created_at) : 0);
}

/** Longest wait between two window checks; a browser clamps longer timers. */
const MAX_TIMER_MS = 2_147_000_000;

/** Milliseconds until the next notice opens or closes its display window, or null when none will. */
export function nextWindowChangeMs(notices: readonly UserNotification[], now: number = Date.now()): number | null {
    let next: number | null = null;
    for (const n of notices) {
        for (const at of [n.start_time, n.end_time]) {
            const time = at ? Date.parse(at) : NaN;
            if (time > now && (next === null || time < next)) next = time;
        }
    }
    return next === null ? null : Math.min(next - now, MAX_TIMER_MS);
}

/**
 * The unread, active notices worth a toast that are not in `seen`. An
 * immediate notice is left out: it opens its own dialog.
 */
export function arrivedNotices(
    notices: readonly UserNotification[],
    seen: ReadonlySet<string>,
    now: number = Date.now(),
): UserNotification[] {
    return notices.filter(
        (n) =>
            !seen.has(n.appsheet_key) &&
            isActive(n, now) &&
            n.read_status !== true &&
            (n.priority ?? "").toUpperCase() !== "IMMEDIATE",
    );
}

export interface NotificationContextValue {
    /** Every active notice, read or not, newest first, with this session's reads applied to `read_status`. */
    recent: UserNotification[];
    immediate: UserNotification[];
    urgent: UserNotification[];
    informative: UserNotification[];
    unreadCount: number;
    isLoading: boolean;
    dismiss: (key: string) => void;
    markSeen: (key: string) => void;
    refetch: () => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export interface NotificationProviderProps {
    children: ReactNode;
    /** Show a notice that arrives while the app is open as a toast, top right. Default true. */
    toasts?: boolean;
}

/**
 * Holds the signed-in user's notices. Under a `LiveEventsProvider` it hears
 * `notification:<sub>` and refetches when a notice arrives or is read
 * elsewhere; without one it fetches at sign-in and on `refetch` only.
 */
export function NotificationProvider({ children, toasts = true }: NotificationProviderProps) {
    const { isAuthenticated, user } = useAuth();
    const [allNotifications, setAllNotifications] = useState<UserNotification[]>([]);
    const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(new Set());
    const [readKeys, setReadKeys] = useState<Set<string>>(new Set());
    const [isLoading, setIsLoading] = useState(false);
    const fetchingRef = useRef(false);
    // Toasts go to notices not in `seen`. It is set from the first fetch since
    // sign-in (not from a render: two fetches can land in one), so opening the
    // app toasts nothing it already held.
    const seenRef = useRef<Set<string> | null>(null);

    // Asked for while a fetch was running: that fetch may predate the change, so
    // one more runs after it (several asks still make one).
    const againRef = useRef(false);

    const doFetch = useCallback(async () => {
        if (fetchingRef.current) {
            againRef.current = true;
            return;
        }
        fetchingRef.current = true;
        setIsLoading(true);
        try {
            do {
                againRef.current = false;
                try {
                    const data = await fetchUserNotifications();
                    if (seenRef.current === null) {
                        const at = Date.now();
                        seenRef.current = new Set(data.filter((n) => isActive(n, at)).map((n) => n.appsheet_key));
                    }
                    setAllNotifications(data);
                } catch {
                    // swallow — don't surface notification fetch errors to UI
                }
            } while (againRef.current);
        } finally {
            fetchingRef.current = false;
            setIsLoading(false);
        }
    }, []);

    const refetch = useCallback(() => {
        void doFetch();
    }, [doFetch]);

    // The centre's own topic: a notice arrived, or one was read in another tab
    // or app. `ready` and `resync` follow a gap in the stream, so refetch then too.
    const sub = isAuthenticated ? user?.sub : undefined;
    useLiveEvent(sub ? `notification:${sub}` : null, refetch);

    // A notice can be delivered before its window opens; nothing is sent when
    // it opens, so wake at the next start or end and re-filter.
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const wait = nextWindowChangeMs(allNotifications);
        if (wait === null) return;
        const timer = window.setTimeout(() => setNow(Date.now()), wait + 50);
        return () => window.clearTimeout(timer);
    }, [allNotifications, now]);

    // Toasts: the notices that turned up after the first fetch.
    const [arrived, setArrived] = useState<UserNotification[]>([]);
    useEffect(() => {
        if (!isAuthenticated) {
            seenRef.current = null;
            setArrived([]);
        }
    }, [isAuthenticated]);
    useEffect(() => {
        if (seenRef.current === null) return;
        const fresh = arrivedNotices(allNotifications, seenRef.current, Date.now());
        if (fresh.length === 0) return;
        for (const n of fresh) seenRef.current.add(n.appsheet_key);
        setArrived((prev) => [...prev, ...fresh]);
    }, [allNotifications, now]);
    const closeToast = useCallback((key: string) => {
        setArrived((prev) => prev.filter((n) => n.appsheet_key !== key));
    }, []);

    useEffect(() => {
        if (!isAuthenticated) {
            setAllNotifications([]);
            setDismissedKeys(new Set());
            setReadKeys(new Set());
            return;
        }
        void doFetch();
    // intentionally runs once on auth state change only — explicit refetch handles the rest
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAuthenticated]);

    const markSeen = useCallback((appsheetKey: string) => {
        setReadKeys((prev) => new Set([...prev, appsheetKey]));
        const notification = allNotifications.find((n) => n.appsheet_key === appsheetKey);
        if (notification?.users_notification_key) {
            void markNotificationRead(notification.users_notification_key);
        }
    }, [allNotifications]);

    const dismiss = useCallback((appsheetKey: string) => {
        setDismissedKeys((prev) => new Set([...prev, appsheetKey]));
        markSeen(appsheetKey);
    }, [markSeen]);

    // Dismissing hides a banner or dialog, not the notice: the centre keeps it, as read.
    const recent = allNotifications
        .filter((n) => isActive(n, now))
        .map((n) =>
            n.read_status !== true && (readKeys.has(n.appsheet_key) || dismissedKeys.has(n.appsheet_key))
                ? { ...n, read_status: true }
                : n,
        )
        .sort(byNewest);

    const activeVisible = allNotifications.filter(
        (n) =>
            isActive(n, now) &&
            !dismissedKeys.has(n.appsheet_key) &&
            n.read_status !== true &&
            !readKeys.has(n.appsheet_key),
    );

    const immediate = activeVisible.filter((n) => n.priority === "IMMEDIATE");
    const urgent = activeVisible.filter((n) => n.priority === "URGENT");
    const informative = activeVisible.filter((n) => n.priority === "INFORMATIVE");
    const unreadCount = activeVisible.length;

    return (
        <NotificationContext.Provider
            value={{
                recent,
                immediate,
                urgent,
                informative,
                unreadCount,
                isLoading,
                dismiss,
                markSeen,
                refetch,
            }}
        >
            {children}
            {toasts ? (
                <NotificationToasts
                    notices={arrived.filter(
                        (n) => !readKeys.has(n.appsheet_key) && !dismissedKeys.has(n.appsheet_key),
                    )}
                    onClose={closeToast}
                />
            ) : null}
        </NotificationContext.Provider>
    );
}

export function useNotifications(): NotificationContextValue {
    const ctx = useContext(NotificationContext);
    if (!ctx) throw new Error("useNotifications must be used within NotificationProvider");
    return ctx;
}
