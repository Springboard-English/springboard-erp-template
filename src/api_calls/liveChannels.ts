import { API_CONFIG } from "../config/api";
import { fetchWithRefresh } from "./fetchWithRefresh";
import type { ChannelSnapshot, ListenToChannel } from "./liveChannelStore";
import { LiveEventsHttpError, readLiveEvents, type LiveEvent } from "./liveEvents";

/**
 * Live events over Firestore, or over the API's own stream: the API says which
 * (`GET /v2/live-channels`), so either can be switched on without a release.
 *
 * For Firestore the API answers with one secret document address per topic the
 * caller may hear, good for a quarter of an hour. This listens to them without
 * signing in, asks for the next addresses in time, and turns each newer
 * document into the same event the stream would have sent.
 */

/** What `GET /v2/live-channels` answers. */
export interface LiveChannels {
    transport: "firestore" | "stream";
    /** Seconds until the caller should ask again. */
    renew_in: number;
    /** Seconds until these addresses go quiet. */
    expires_in: number;
    /** The server's time at the answer (ISO). */
    as_of: string;
    project_id: string | null;
    database_id: string | null;
    api_key: string | null;
    channels: { topic: string; channel: string }[];
}

/** Hears the events of one connection, and whether it is live right now. */
export interface LiveEventSink {
    onEvent: (event: LiveEvent) => void;
    /** Called when updates stop arriving (false) and when they do again (true). */
    onLive: (live: boolean) => void;
}

// The API answers at most this many topics at a time.
const TOPICS_PER_REQUEST = 20;
// A document written this recently when the screen opened may be news to it:
// its own data was read before it started to listen.
const NEWS_MS = 60_000;
// A topic with no address is one the caller may not hear, or one they were
// given a moment ago (a student who has just joined): ask again this soon.
const MISSING_RETRY_MS = [1_000, 3_000, 10_000];
const RENEW_RETRY_MIN_MS = 2_000;
const RENEW_RETRY_MAX_MS = 30_000;

/** One address being listened to, and whether the server confirms it is current. */
interface Subscription {
    channel: string;
    current: boolean;
    stop: () => void;
}

/** The addresses for these topics, merged when it takes several requests. */
export async function fetchLiveChannels(
    topics: readonly string[],
    signal: AbortSignal,
): Promise<LiveChannels> {
    const requests: Promise<LiveChannels>[] = [];
    for (let start = 0; start < topics.length; start += TOPICS_PER_REQUEST) {
        requests.push(fetchOnce(topics.slice(start, start + TOPICS_PER_REQUEST), signal));
    }
    const answers = await Promise.all(requests);
    return {
        ...answers[0],
        // One answer moving back to the stream moves the whole connection.
        transport: answers.every((a) => a.transport === "firestore") ? "firestore" : "stream",
        renew_in: Math.min(...answers.map((a) => a.renew_in)),
        expires_in: Math.min(...answers.map((a) => a.expires_in)),
        channels: answers.flatMap((a) => a.channels),
    };
}

/** One request, for at most `TOPICS_PER_REQUEST` topics. */
async function fetchOnce(topics: readonly string[], signal: AbortSignal): Promise<LiveChannels> {
    const query = new URLSearchParams();
    for (const topic of topics) query.append("topic", topic);
    const response = await fetchWithRefresh(
        `${API_CONFIG.baseURL}/v2/live-channels?${query.toString()}`,
        { signal },
    );
    if (!response.ok) throw new LiveEventsHttpError(response.status);
    const body = (await response.json()) as { objects: LiveChannels[] };
    return body.objects[0];
}

/**
 * Hear `topics` until the connection ends or `signal` aborts, over whichever
 * transport the API names. Resolves when the caller should connect again at
 * once; rejects when it should wait first.
 */
export async function followLiveEvents(
    topics: readonly string[],
    sink: LiveEventSink,
    signal: AbortSignal,
): Promise<void> {
    let grant: LiveChannels;
    try {
        grant = await fetchLiveChannels(topics, signal);
    } catch (error) {
        // An API from before the route existed has only the stream.
        if (!(error instanceof LiveEventsHttpError && error.status === 404)) throw error;
        return readStream(topics, sink, signal);
    }
    if (grant.transport === "stream") return readStream(topics, sink, signal);
    // Loaded only when used: the Firestore SDK is heavier than the rest of this.
    const { openChannelStore } = await import("./liveChannelStore");
    if (signal.aborted) return;
    await new ChannelConnection(topics, grant, openChannelStore(grant), sink, signal).run();
}

/** The API's own stream, which is live from its `ready`. */
function readStream(
    topics: readonly string[],
    { onEvent, onLive }: LiveEventSink,
    signal: AbortSignal,
): Promise<void> {
    return readLiveEvents(
        topics,
        (event) => {
            if (event.type === "ready") onLive(true);
            onEvent(event);
        },
        signal,
    );
}

/** One screen's listeners, moved to new addresses as the old ones run out. */
class ChannelConnection {
    private readonly topics: readonly string[];
    private readonly listen: ListenToChannel;
    private readonly sink: LiveEventSink;
    private readonly signal: AbortSignal;
    private grant: LiveChannels;
    private grantedAt = Date.now();
    private current: Subscription[] = [];
    /** The newest version heard of each topic, so none is told twice or undone. */
    private readonly heard = new Map<string, number>();
    /** The topics that have had an address on this connection. */
    private readonly known = new Set<string>();
    /** How often a topic with no address has been asked for again. */
    private asked = 0;
    private ready = false;
    private live = false;
    private expired = false;
    private fail: (error: unknown) => void = () => undefined;

    /** A connection for `topics` at the addresses of `grant`. */
    constructor(
        topics: readonly string[],
        grant: LiveChannels,
        listen: ListenToChannel,
        sink: LiveEventSink,
        signal: AbortSignal,
    ) {
        this.topics = topics;
        this.grant = grant;
        this.listen = listen;
        this.sink = sink;
        this.signal = signal;
    }

    /** Listen until aborted, until the API says to use the stream, or until a
     *  listener fails: Firestore never restarts one, so the caller reconnects. */
    async run(): Promise<void> {
        const failed = new Promise<never>((_, reject) => {
            this.fail = reject;
        });
        try {
            await Promise.race([failed, this.keepListening()]);
        } finally {
            for (const subscription of this.current) subscription.stop();
            this.current = [];
        }
    }

    /** Open the first addresses, then move to the next ones in time. */
    private async keepListening(): Promise<void> {
        await this.subscribe();
        if (this.signal.aborted) return;
        this.ready = true;
        // After every listener is on, so what the screen now reads and what it
        // will hear leave no gap.
        this.sink.onEvent({ type: "ready" });
        this.tellNews();
        this.updateLive();
        while (!this.signal.aborted) {
            // Counted from the answer, not from now: a listener that took long
            // to connect may already hold addresses that have run out.
            const held = Date.now() - this.grantedAt;
            const due = this.grant.renew_in * 1000 - held;
            const soon = this.missing() ? MISSING_RETRY_MS[this.asked] : undefined;
            const early = soon !== undefined && soon < due;
            await sleep(early ? soon : due, this.signal);
            const next = await this.renew(this.grantedAt + this.grant.expires_in * 1000);
            if (!next || next.transport === "stream") return;
            const found = next.channels.some((c) => !this.known.has(c.topic));
            if (early) {
                this.asked++;
                if (!found) {
                    // Still refused: stay on the addresses held until they are due.
                    this.updateLive();
                    continue;
                }
            }
            this.grant = next;
            this.grantedAt = Date.now();
            const missed = this.expired || found;
            await this.subscribe();
            if (this.signal.aborted) return;
            this.expired = false;
            // Nothing was heard between the old address's end and now, nor
            // before a topic's first one.
            if (missed) this.sink.onEvent({ type: "resync" });
            this.tellNews();
            this.updateLive();
        }
    }

    /** The next addresses, asked for until the API answers; null once aborted.
     *  Past `expiresAt` the old ones are silent, so the screen is not live. */
    private async renew(expiresAt: number): Promise<LiveChannels | null> {
        for (let attempt = 0; !this.signal.aborted; attempt++) {
            if (Date.now() >= expiresAt) {
                this.expired = true;
                this.updateLive();
            }
            try {
                return await fetchLiveChannels(this.topics, this.signal);
            } catch (error) {
                // Signed out or refused: not ours to retry.
                const status = error instanceof LiveEventsHttpError ? error.status : 0;
                if (status >= 400 && status < 500 && status !== 429) throw error;
            }
            const ceiling = Math.min(RENEW_RETRY_MAX_MS, RENEW_RETRY_MIN_MS * 2 ** attempt);
            await sleep(ceiling / 2 + (Math.random() * ceiling) / 2, this.signal);
        }
        return null;
    }

    /** Documents written just before this opened, told once it is ready. */
    private news: (() => void)[] = [];

    /** Tell what was written while the screen was still opening. */
    private tellNews(): void {
        const news = this.news;
        this.news = [];
        for (const tell of news) tell();
    }

    /** Listen at the grant's addresses; once the server has answered for all of
     *  them, stop the previous ones. */
    private async subscribe(): Promise<void> {
        const previous = this.current;
        const asOf = Date.parse(this.grant.as_of);
        const next: Subscription[] = [];
        const answered = this.grant.channels.map(
            ({ topic, channel }) =>
                new Promise<void>((resolve) => {
                    const subscription: Subscription = {
                        channel,
                        current: false,
                        stop: () => undefined,
                    };
                    next.push(subscription);
                    subscription.stop = this.listen(
                        channel,
                        (snapshot) => {
                            const opening = !this.known.has(topic) && !subscription.current;
                            subscription.current = snapshot.fromServer;
                            if (snapshot.fromServer) {
                                if (opening) this.hearFirst(topic, snapshot, asOf);
                                else this.hear(topic, snapshot);
                                resolve();
                            }
                            this.updateLive();
                        },
                        (error) => this.fail(error),
                    );
                }),
        );
        // Both, while moving: the API sends to both, and `heard` drops repeats.
        this.current = [...previous, ...next];
        await Promise.race([Promise.all(answered), aborted(this.signal)]);
        for (const { topic } of this.grant.channels) this.known.add(topic);
        for (const subscription of previous) subscription.stop();
        this.current = this.current.filter((s) => !previous.includes(s));
    }

    /** What an address held when the screen opened. Its own read is newer than
     *  an old document, so only one written since about then is passed on. */
    private hearFirst(topic: string, snapshot: ChannelSnapshot, asOf: number): void {
        if (!snapshot.data) return;
        if (snapshot.data.sentAt >= asOf - NEWS_MS) {
            this.news.push(() => this.hear(topic, snapshot));
        } else {
            this.heard.set(topic, snapshot.data.version);
        }
    }

    /** Pass on a document if it is newer than what this topic last said. */
    private hear(topic: string, { data }: ChannelSnapshot): void {
        if (!data || data.version <= (this.heard.get(topic) ?? 0)) return;
        this.heard.set(topic, data.version);
        const event: LiveEvent = { type: "status", topic, status: data.status };
        if (data.fields) event.fields = data.fields;
        this.sink.onEvent(event);
    }

    /** Whether a topic asked for has no address. */
    private missing(): boolean {
        return this.topics.some((topic) => !this.grant.channels.some((c) => c.topic === topic));
    }

    /** Live while every topic has an address the server confirms is current. */
    private updateLive(): void {
        const wanted = new Set(this.grant.channels.map((c) => c.channel));
        const current = this.current.filter((s) => s.current).length;
        // While moving, either the old set or the new one is enough.
        // A topic still being asked for again is not heard yet.
        const settled = !this.missing() || this.asked >= MISSING_RETRY_MS.length;
        const live = this.ready && !this.expired && settled && current >= wanted.size;
        if (live === this.live) return;
        this.live = live;
        this.sink.onLive(live);
    }
}

/** Resolves once `signal` aborts. */
function aborted(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        if (signal.aborted) resolve();
        else signal.addEventListener("abort", () => resolve(), { once: true });
    });
}

/** Resolve after `ms`, or as soon as `signal` aborts. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
            window.clearTimeout(timer);
            signal.removeEventListener("abort", done);
            resolve();
        };
        const timer = window.setTimeout(done, ms);
        signal.addEventListener("abort", done);
    });
}
