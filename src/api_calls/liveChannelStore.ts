import { getApps, initializeApp } from "firebase/app";
import {
    doc,
    initializeFirestore,
    memoryLocalCache,
    onSnapshot,
    Timestamp,
    type Firestore,
} from "firebase/firestore";

/**
 * The one module that loads the Firestore SDK. Imported only through
 * `import()`, so an app that never goes live on Firestore never downloads it.
 */

/** Which database the channels are in. */
export interface ChannelStoreConfig {
    project_id: string | null;
    database_id: string | null;
    api_key: string | null;
}

/** The newest event of one channel. */
export interface ChannelData {
    version: number;
    status: string | null;
    /** The topic's whole state, for a kind that sends it. */
    fields?: Record<string, unknown>;
    /** When the server wrote it, in ms. */
    sentAt: number;
}

/** What a channel holds now; no `data` while nothing was sent there. */
export interface ChannelSnapshot {
    /** False while offline: the document may be behind. */
    fromServer: boolean;
    data?: ChannelData;
}

/** Listen to one channel until the returned function is called. An error ends
 *  the listener for good. */
export type ListenToChannel = (
    channel: string,
    onChange: (snapshot: ChannelSnapshot) => void,
    onError: (error: unknown) => void,
) => () => void;

const COLLECTION = "liveChannels";
const stores = new Map<string, Firestore>();

/** A listener on the configured database, sharing one connection per tab. */
export function openChannelStore(config: ChannelStoreConfig): ListenToChannel {
    const store = firestoreFor(config);
    return (channel, onChange, onError) =>
        onSnapshot(
            doc(store, COLLECTION, channel),
            // Without this, going offline would say nothing.
            { includeMetadataChanges: true },
            (snapshot) =>
                onChange({
                    fromServer: !snapshot.metadata.fromCache,
                    data: toChannelData(snapshot.data()),
                }),
            onError,
        );
}

/** The tab's Firestore for this database. Its own named app, so it never meets
 *  another Firebase the host app may use, and nothing is kept on the device. */
function firestoreFor({ project_id, database_id, api_key }: ChannelStoreConfig): Firestore {
    if (!project_id || !database_id) throw new Error("Live channels: no database configured.");
    const name = `live-channels:${project_id}:${database_id}`;
    let store = stores.get(name);
    if (!store) {
        const app =
            getApps().find((a) => a.name === name) ??
            initializeApp({ projectId: project_id, ...(api_key ? { apiKey: api_key } : {}) }, name);
        store = initializeFirestore(app, { localCache: memoryLocalCache() }, database_id);
        stores.set(name, store);
    }
    return store;
}

/** A document as the API writes it; undefined for none, or one of another shape. */
export function toChannelData(raw: Record<string, unknown> | undefined): ChannelData | undefined {
    if (!raw || typeof raw.v !== "number") return undefined;
    const data: ChannelData = {
        version: raw.v,
        status: typeof raw.s === "string" ? raw.s : null,
        sentAt: raw.t instanceof Timestamp ? raw.t.toMillis() : 0,
    };
    if (typeof raw.f === "object" && raw.f !== null && !Array.isArray(raw.f)) {
        data.fields = raw.f as Record<string, unknown>;
    }
    return data;
}
