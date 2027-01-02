import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";

import { followLiveEvents, sleep } from "../api_calls/liveChannels";
import { LiveEventsHttpError, type LiveEvent } from "../api_calls/liveEvents";

/**
 * One live connection per tab, shared by every screen that asks for a topic.
 *
 * A screen calls `useLiveTopic("submission:<key>", [queryKey])`; the provider
 * keeps one connection open for the union of topics on screen, over Firestore
 * or `GET /v2/events` as the API says (`followLiveEvents`), and on an event
 * invalidates the queries registered for it, merged into one refetch per
 * second. A screen that wants the event itself calls `useLiveEvent` on the same
 * stream. The stream is open only while some topic is asked for and the tab has
 * not been hidden for a minute; both hooks return whether it is live. While it
 * is not, every screen gets a `resync` about once a minute, so one behind a
 * network that blocks the connection still catches up.
 */

/** What a `useLiveEvent` handler is given: a topic's status, or a stream-wide event. */
export type LiveEventMessage = Exclude<LiveEvent, { type: "close" }>;

/** One screen's interest in a topic: queries to refetch, or a handler to call. */
interface Registration {
    keys: readonly QueryKey[];
    onEvent?: (event: LiveEventMessage) => void;
}

interface LiveEventsContextValue {
    register: (topic: string, registration: Registration) => () => void;
    connected: boolean;
}

const LiveEventsContext = createContext<LiveEventsContextValue | null>(null);

// A topic-set change reopens the stream once the screen settles.
const REOPEN_DEBOUNCE_MS = 250;
// Invalidations within this window become one refetch per query.
const FLUSH_MS = 1_000;
const HIDDEN_CLOSE_MS = 60_000;
const BACKOFF_MIN_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;
// How often a screen that is not live is told to reread; jittered, so a room
// that lost its network together does not come back together.
const FALLBACK_MIN_MS = 45_000;
const FALLBACK_MAX_MS = 75_000;

/** The backoff before reconnect attempt `attempt`, jittered so tabs spread out. */
export function reconnectDelayMs(attempt: number, random: () => number = Math.random): number {
    const ceiling = Math.min(BACKOFF_MAX_MS, BACKOFF_MIN_MS * 2 ** attempt);
    return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

/** Holds the tab's live stream; mount once, inside the QueryClientProvider. */
export function LiveEventsProvider({ children }: { children: ReactNode }) {
    const queryClient = useQueryClient();
    // topic -> registration id -> what it refreshes or calls
    const registrations = useRef(new Map<string, Map<number, Registration>>());
    const nextId = useRef(0);
    const [topicsVersion, setTopicsVersion] = useState(0);
    const [connected, setConnected] = useState(false);
    const [visible, setVisible] = useState(
        () => typeof document === "undefined" || document.visibilityState !== "hidden",
    );

    // Stable for the provider's life: a new identity would re-run every
    // screen's registration, and each re-run would reopen the stream.
    const register = useCallback((topic: string, registration: Registration) => {
        const id = nextId.current++;
        const byId = registrations.current.get(topic) ?? new Map<number, Registration>();
        const isNewTopic = byId.size === 0;
        byId.set(id, registration);
        registrations.current.set(topic, byId);
        if (isNewTopic) setTopicsVersion((v) => v + 1);
        return () => {
            byId.delete(id);
            if (byId.size === 0 && registrations.current.get(topic) === byId) {
                registrations.current.delete(topic);
                setTopicsVersion((v) => v + 1);
            }
        };
    }, []);
    const value = useMemo<LiveEventsContextValue>(
        () => ({ register, connected }),
        [register, connected],
    );

    // A tab hidden for a minute drops its stream; coming back reopens it, and
    // the `ready` it gets refetches whatever moved meanwhile.
    useEffect(() => {
        if (typeof document === "undefined") return;
        let timer: number | undefined;
        const onChange = () => {
            window.clearTimeout(timer);
            if (document.visibilityState === "hidden") {
                timer = window.setTimeout(() => setVisible(false), HIDDEN_CLOSE_MS);
            } else {
                setVisible(true);
            }
        };
        document.addEventListener("visibilitychange", onChange);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", onChange);
        };
    }, []);

    useEffect(() => {
        const topics = [...registrations.current.keys()].sort();
        if (topics.length === 0 || !visible) {
            setConnected(false);
            return;
        }
        const controller = new AbortController();
        const pending = new Set<string>();
        let flushTimer: number | undefined;

        const flush = () => {
            flushTimer = undefined;
            for (const raw of pending) {
                void queryClient.invalidateQueries({ queryKey: JSON.parse(raw) as QueryKey });
            }
            pending.clear();
        };
        // Refetch the registrations' queries (once a second) and call their
        // handlers (at once). A handler that throws must not end the stream.
        const handOut = (regs: Iterable<Registration>, event: LiveEventMessage) => {
            for (const { keys, onEvent: handler } of regs) {
                for (const key of keys) pending.add(JSON.stringify(key));
                try {
                    handler?.(event);
                } catch (error) {
                    console.error("live events: a handler failed", error);
                }
            }
            if (pending.size > 0 && flushTimer === undefined) {
                flushTimer = window.setTimeout(flush, FLUSH_MS);
            }
        };
        const onEvent = (event: LiveEvent) => {
            if (event.type === "status") {
                handOut(registrations.current.get(event.topic)?.values() ?? [], event);
                return;
            }
            if (event.type === "ready" || event.type === "resync") {
                // A handler on several topics hears a stream-wide event once.
                const regs = new Set<Registration>();
                for (const byId of registrations.current.values()) for (const r of byId.values()) regs.add(r);
                handOut(regs, event);
            }
        };

        // Started before the first connection too: one that never comes up is
        // the case that needs it most.
        let fallbackTimer: number | undefined;
        let isLive = false;
        const armFallback = () => {
            const wait = FALLBACK_MIN_MS + Math.random() * (FALLBACK_MAX_MS - FALLBACK_MIN_MS);
            fallbackTimer = window.setTimeout(() => {
                onEvent({ type: "resync" });
                armFallback();
            }, wait);
        };
        const onLive = (live: boolean) => {
            // Each failed attempt says "not live" again; restarting the timer
            // then would put the reread off for ever.
            if (controller.signal.aborted || live === isLive) return;
            isLive = live;
            setConnected(live);
            window.clearTimeout(fallbackTimer);
            if (!live) armFallback();
        };
        armFallback();

        const run = async () => {
            await sleep(REOPEN_DEBOUNCE_MS, controller.signal);
            let attempt = 0;
            while (!controller.signal.aborted) {
                try {
                    await followLiveEvents(topics, { onEvent, onLive }, controller.signal);
                    attempt = 0; // a clean `close`: reconnect straight away
                } catch (error) {
                    if (controller.signal.aborted) return;
                    onLive(false);
                    // A 4xx other than a rate limit will not mend by retrying soon.
                    const status = error instanceof LiveEventsHttpError ? error.status : 0;
                    const hopeless = status >= 400 && status < 500 && status !== 429;
                    await sleep(
                        hopeless ? BACKOFF_MAX_MS : reconnectDelayMs(attempt++),
                        controller.signal,
                    );
                }
            }
        };
        void run().catch(() => undefined);

        return () => {
            controller.abort();
            window.clearTimeout(flushTimer);
            window.clearTimeout(fallbackTimer);
            setConnected(false);
        };
    }, [topicsVersion, visible, queryClient]);

    return <LiveEventsContext.Provider value={value}>{children}</LiveEventsContext.Provider>;
}

/**
 * Refetch `queryKeys` whenever `topic` (`<kind>:<key>`), or any of a list of
 * topics, moves. Pass `null` or an empty list to subscribe to nothing, as
 * while nothing on screen can still change. Returns true while the stream is
 * live, so a screen can slow its fallback poll. Without a
 * `LiveEventsProvider` it does nothing and returns false.
 */
export function useLiveTopic(
    topic: string | readonly string[] | null | undefined,
    queryKeys: readonly QueryKey[],
): boolean {
    const context = useContext(LiveEventsContext);
    const register = context?.register;
    // Keyed by value: callers build these arrays inline on every render.
    const topics = topic == null ? [] : typeof topic === "string" ? [topic] : [...topic];
    const topicsJson = JSON.stringify(topics.filter(Boolean).sort());
    const keysJson = JSON.stringify(queryKeys);
    useEffect(() => {
        if (!register) return;
        const registration: Registration = { keys: JSON.parse(keysJson) as QueryKey[] };
        const releases = (JSON.parse(topicsJson) as string[]).map((t) => register(t, registration));
        return () => {
            for (const release of releases) release();
        };
    }, [register, topicsJson, keysJson]);
    return Boolean(context?.connected && topicsJson !== "[]");
}

/**
 * Call `onEvent` with each event for `topic` (`<kind>:<key>`): a `status`
 * (with `fields` when the kind sends them), and `ready` or `resync`, after
 * which the screen should reread what it shows. Pass `null` to subscribe to
 * nothing. The latest `onEvent` is called, so it may change every render.
 * Returns true while the stream is live. Without a `LiveEventsProvider` it
 * does nothing and returns false.
 */
export function useLiveEvent(
    topic: string | null | undefined,
    onEvent: (event: LiveEventMessage) => void,
): boolean {
    const context = useContext(LiveEventsContext);
    const register = context?.register;
    const handler = useRef(onEvent);
    useEffect(() => {
        handler.current = onEvent;
    });
    useEffect(() => {
        if (!register || !topic) return;
        return register(topic, { keys: [], onEvent: (event) => handler.current(event) });
    }, [register, topic]);
    return Boolean(context?.connected && topic);
}
