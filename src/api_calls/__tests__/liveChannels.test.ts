import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "firebase/firestore";

import { followLiveEvents, type LiveChannels } from "../liveChannels";
import { toChannelData, type ChannelSnapshot } from "../liveChannelStore";
import type { LiveEvent } from "../liveEvents";

/** One fake listener: what it listens to, and how the test feeds it. */
interface Listener {
    channel: string;
    send: (snapshot: ChannelSnapshot) => void;
    fail: (error: unknown) => void;
    stopped: boolean;
}

const firestore = vi.hoisted(() => ({ listeners: [] as Listener[] }));
vi.mock("../liveChannelStore", async (original) => ({
    ...(await original<typeof import("../liveChannelStore")>()),
    openChannelStore:
        () => (channel: string, send: Listener["send"], fail: Listener["fail"]) => {
            const listener: Listener = { channel, send, fail, stopped: false };
            firestore.listeners.push(listener);
            return () => void (listener.stopped = true);
        },
}));

const START = Date.parse("2027-01-02T07:00:00Z");
const at = (v: number, extra: Partial<ChannelSnapshot["data"] & object> = {}): ChannelSnapshot => ({
    fromServer: true,
    data: { version: v, status: "live", sentAt: Date.now(), ...extra },
});
const empty: ChannelSnapshot = { fromServer: true };

/** The API: each request answers the next window's addresses. */
function api(answer: (call: number, topics: string[]) => Partial<LiveChannels> | Response) {
    const asked: string[][] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            if (!url.includes("/v2/live-channels")) {
                return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("event: ready\ndata: {}\n\n")) }));
            }
            const topics = new URL(url, "http://x").searchParams.getAll("topic");
            asked.push(topics);
            const given = answer(asked.length, topics);
            if (given instanceof Response) return given;
            return Response.json({
                attributes: {},
                objects: [
                    {
                        transport: "firestore",
                        renew_in: 900,
                        expires_in: 1080,
                        as_of: new Date().toISOString(),
                        project_id: "p",
                        database_id: "d",
                        api_key: null,
                        channels: topics.map((topic) => ({ topic, channel: `${topic}@${asked.length}` })),
                        ...given,
                    },
                ],
            });
        }),
    );
    return asked;
}

describe("followLiveEvents", () => {
    let events: LiveEvent[];
    let live: boolean[];
    let controller: AbortController;

    beforeEach(() => {
        vi.useFakeTimers({ now: START });
        firestore.listeners.length = 0;
        events = [];
        live = [];
        controller = new AbortController();
    });
    afterEach(() => {
        controller.abort();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
    const open = () => firestore.listeners.filter((l) => !l.stopped);
    const follow = (topics = ["live_session:k"]) =>
        followLiveEvents(
            topics,
            { onEvent: (e) => events.push(e), onLive: (v) => live.push(v) },
            controller.signal,
        );
    /** Connected to one room, with nothing heard yet. */
    async function connect() {
        void follow().catch(() => undefined);
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].send(empty);
        await tick();
        expect(events).toEqual([{ type: "ready" }]);
        expect(live).toEqual([true]);
        events.length = 0;
    }

    it("is not ready on a cached answer, only on the server's", async () => {
        api(() => ({}));
        void follow();
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].send({ fromServer: false });
        await tick();
        expect(events).toEqual([]);
        expect(live).toEqual([]);
    });

    it("passes on a newer document once, and never an older one", async () => {
        api(() => ({}));
        await connect();
        open()[0].send(at(9, { status: "ended", fields: { status: "ended" } }));
        open()[0].send(at(9, { status: "ended", fields: { status: "ended" } }));
        open()[0].send(at(8, { fields: { status: "live" } }));
        expect(events).toEqual([
            { type: "status", topic: "live_session:k", status: "ended", fields: { status: "ended" } },
        ]);
    });

    it("tells the same status twice when it happened twice", async () => {
        api(() => ({}));
        await connect();
        open()[0].send(at(1, { status: "new" }));
        open()[0].send(at(2, { status: "new" }));
        expect(events).toHaveLength(2);
    });

    it("ignores an old document on opening, so the clock cannot go back", async () => {
        api(() => ({}));
        void follow();
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].send(at(5, { sentAt: START - 10 * 60_000, fields: { deadlineAt: "old" } }));
        await tick();
        expect(events).toEqual([{ type: "ready" }]);
    });

    it("asks again for a room it has just joined, and is not live until then", async () => {
        const asked = api((call, topics) => ({
            channels: call < 3 ? [] : topics.map((topic) => ({ topic, channel: `${topic}@1` })),
        }));
        void follow();
        await vi.waitFor(() => expect(events).toEqual([{ type: "ready" }]));
        expect(live).toEqual([]);
        await tick(1_000);
        expect(asked).toHaveLength(2);
        await tick(3_000);
        expect(asked).toHaveLength(3);
        open()[0].send(at(5, { sentAt: Date.now() - 2_000, fields: { status: "live" } }));
        await tick();
        expect(events.slice(1)).toEqual([
            { type: "resync" },
            { type: "status", topic: "live_session:k", status: "live", fields: { status: "live" } },
        ]);
        expect(live).toEqual([true]);
        await tick(60_000);
        expect(asked).toHaveLength(3);
    });

    it("stops asking for a topic the caller may not hear, and keeps hearing the rest", async () => {
        const asked = api(() => ({ channels: [{ topic: "class:a", channel: "a@1" }] }));
        void follow(["class:a", "class:b"]);
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].send(empty);
        await tick(15_000);
        expect(asked).toHaveLength(4);
        expect(firestore.listeners).toHaveLength(1);
        expect(live).toEqual([true]);
        expect(events).toEqual([{ type: "ready" }]);
        await tick(600_000);
        expect(asked).toHaveLength(4);
    });

    it("tells what was sent between the screen's read and its listening", async () => {
        api(() => ({}));
        void follow();
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].send(at(5, { sentAt: START - 2_000, fields: { status: "live" } }));
        await tick();
        expect(events).toEqual([
            { type: "ready" },
            { type: "status", topic: "live_session:k", status: "live", fields: { status: "live" } },
        ]);
    });

    it("is not live while offline, and hears the newest state on return", async () => {
        api(() => ({}));
        await connect();
        open()[0].send({ fromServer: false });
        expect(live).toEqual([true, false]);
        open()[0].send(at(7, { fields: { recordings: { a: {}, b: {} } } }));
        expect(live).toEqual([true, false, true]);
        expect(events).toHaveLength(1);
    });

    it("moves to the next address with no gap, no repeat and no reread", async () => {
        const asked = api(() => ({}));
        await connect();
        open()[0].send(at(3));
        events.length = 0;
        await tick(900_000);
        await vi.waitFor(() => expect(open()).toHaveLength(2));
        const [old, next] = open();
        old.send(at(4)); // still heard while the new one connects
        next.send(at(4)); // the API sends to both
        await tick();
        expect(events).toHaveLength(1);
        expect(asked).toHaveLength(2);
        expect(open()).toEqual([next]);
        expect(live).toEqual([true]);
    });

    it("keeps the old address while the API is down, and rereads if it ran out", async () => {
        api((call) => (call === 1 || call > 12 ? {} : new Response(null, { status: 503 })));
        await connect();
        await tick(1_000_000);
        expect(live).toEqual([true]);
        await tick(300_000);
        expect(live).toEqual([true, false]);
        await vi.waitFor(() => expect(open()).toHaveLength(2));
        open()[1].send(empty);
        await tick();
        expect(events).toEqual([{ type: "resync" }]);
        expect(live).toEqual([true, false, true]);
    });

    it("rejects and stops listening when Firestore ends a listener", async () => {
        api(() => ({}));
        const ended = follow();
        const outcome = ended.then(() => "resolved", () => "rejected");
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].fail(new Error("permission-denied"));
        expect(await outcome).toBe("rejected");
        expect(open()).toHaveLength(0);
    });

    it("stops hearing a topic the caller lost", async () => {
        api((call) => (call === 1 ? {} : { channels: [] }));
        await connect();
        await tick(901_000);
        expect(open()).toHaveLength(0);
    });

    it("returns to the stream at the next renewal when the API says so", async () => {
        api((call) => (call === 1 ? {} : { transport: "stream", channels: [] }));
        const ended = follow();
        await vi.waitFor(() => expect(open()).toHaveLength(1));
        open()[0].send(empty);
        await tick(901_000);
        await expect(ended).resolves.toBeUndefined();
        expect(open()).toHaveLength(0);
    });

    it.each([
        ["the API names it", () => ({ transport: "stream" as const, channels: [] })],
        ["the API is older than the route", () => new Response(null, { status: 404 })],
    ])("uses the stream when %s", async (_, answer) => {
        api(answer);
        void follow().catch(() => undefined);
        await vi.waitFor(() => expect(events).toEqual([{ type: "ready" }]));
        expect(live).toEqual([true]);
        expect(firestore.listeners).toHaveLength(0);
    });

    it("asks for more than twenty topics in parts", async () => {
        const asked = api(() => ({}));
        void follow(Array.from({ length: 45 }, (_, n) => `esign_document:${n}`));
        await vi.waitFor(() => expect(open()).toHaveLength(45));
        expect(asked.map((t) => t.length)).toEqual([20, 20, 5]);
    });
});

describe("toChannelData", () => {
    it("reads a document as the API writes it", () => {
        const t = Timestamp.fromMillis(START);
        expect(toChannelData({ v: 3, s: "live", t, x: t, f: { status: "live" } })).toEqual({
            version: 3,
            status: "live",
            sentAt: START,
            fields: { status: "live" },
        });
        expect(toChannelData({ v: 3, s: null, t })).toEqual({ version: 3, status: null, sentAt: START });
        expect(toChannelData(undefined)).toBeUndefined();
        expect(toChannelData({ s: "x" })).toBeUndefined();
    });
});
