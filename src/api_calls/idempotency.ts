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
  const previous = current;
  current = op;
  try {
    await run();
  } finally {
    current = previous;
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
 * API inside an operation. The n-th POST to a URL in an attempt gets the n-th
 * key, so a retry of the whole attempt lines up with the first.
 */
export function nextOperationKey(input: string, method: string): OperationKey | null {
  const op = current;
  if (!op || method.toUpperCase() !== "POST") return null;
  if (!input.startsWith(`${API_CONFIG.baseURL}/`)) return null;
  const n = op.sent.get(input) ?? 0;
  op.sent.set(input, n + 1);
  return { op, key: `${op.key}:${n}:${input.slice(API_CONFIG.baseURL.length)}`.slice(0, 255) };
}
