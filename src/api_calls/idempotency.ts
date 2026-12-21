// One user action, one idempotency key.
//
// A dialog opens an operation and runs each Save inside it. Every POST to the
// API made while a Save runs carries a key derived from the operation's: the
// same Save sent again (a double click, a retry after the response was lost)
// sends the same keys, and the API answers it from the first send instead of
// doing it twice. A Save whose POSTs all succeeded rotates the key, so the next
// Save is a new action.
import { API_CONFIG } from "../config/api";

/** The header the API replays a repeated action by. */
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

/** One user action: its key, and what the current attempt has sent. */
export interface IdempotentOperation {
  key: string;
  /** POSTs per route in this attempt, so a Save that posts twice keys each. */
  sent: Map<string, number>;
  /** Whether every keyed POST in this attempt answered 2xx. */
  allOk: boolean;
}

let current: IdempotentOperation | null = null;

/** A new operation for an action about to start (a dialog opening). */
export function newOperation(): IdempotentOperation {
  return { key: crypto.randomUUID(), sent: new Map(), allOk: true };
}

/**
 * Run one attempt of `op`'s action. POSTs to the API sent while `run` is
 * pending are keyed from `op`. Returns the operation the next attempt should
 * use: the same one, or a fresh one when every POST of this attempt succeeded.
 */
export async function runOperation(
  op: IdempotentOperation,
  run: () => void | Promise<void>,
): Promise<IdempotentOperation> {
  op.sent = new Map();
  op.allOk = true;
  current = op;
  try {
    await run();
  } finally {
    // Only our own: an overlapping attempt that started later owns it now, and
    // restoring an older one would leave it keying unrelated POSTs.
    if (current === op) current = null;
  }
  return op.allOk && op.sent.size > 0 ? newOperation() : op;
}

/** A keyed request: the operation it counts against, and its header value. */
export interface OperationKey {
  op: IdempotentOperation;
  key: string;
}

/**
 * The key for a request about to go out, or null when it is not a POST to the
 * API inside an operation. The n-th identical POST in an attempt gets the n-th
 * key, so a retry of the whole attempt lines up with the first.
 */
export function nextOperationKey(
  input: string,
  method: string,
  body?: BodyInit | null,
): OperationKey | null {
  const op = current;
  if (!op || method.toUpperCase() !== "POST") return null;
  if (!input.startsWith(`${API_CONFIG.baseURL}/`)) return null;
  // The body is part of the request's identity, so a Save re-sent after the
  // user edited the form is a new request, not a replay of the old one.
  const id = `${input}#${typeof body === "string" ? hash(body) : ""}`;
  const n = op.sent.get(id) ?? 0;
  op.sent.set(id, n + 1);
  return { op, key: `${op.key}:${n}:${id.slice(API_CONFIG.baseURL.length)}`.slice(0, 255) };
}

/** A short FNV-1a digest of `text`; identity, not security. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
