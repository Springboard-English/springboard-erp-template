import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const STORAGE_PREFIX = "scroll_positions";
/** History entries remembered; the oldest go first. */
export const MAX_SCROLL_ENTRIES = 50;
/** Frames a restore keeps trying while the page grows tall enough. */
const RESTORE_FRAMES = 90;

function storageKey(name: string): string {
  return `${STORAGE_PREFIX}:${name}`;
}

/** The positions kept for the scroller `name`, by history entry key; `{}` for nothing or junk. */
export function readScrollPositions(name: string): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(storageKey(name)) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
    );
  } catch {
    return {};
  }
}

/**
 * `positions` with `key` set to `top`, moved to the newest place, and only the
 * newest `MAX_SCROLL_ENTRIES` kept.
 */
export function withScrollPosition(
  positions: Record<string, number>,
  key: string,
  top: number,
): Record<string, number> {
  const rest = Object.entries(positions).filter(([k]) => k !== key);
  return Object.fromEntries([...rest, [key, top] as [string, number]].slice(-MAX_SCROLL_ENTRIES));
}

function writeScrollPosition(name: string, key: string, top: number): void {
  try {
    sessionStorage.setItem(storageKey(name), JSON.stringify(withScrollPosition(readScrollPositions(name), key, top)));
  } catch {
    // Without storage Back opens at the top, as it did before.
  }
}

/** React Router's key for an entry it did not make (a fresh load), shared by every such entry. */
const UNKEYED = "default";
/** Where a fresh load's own key is kept, in its history entry's state. */
const ENTRY_ID_FIELD = "sbScrollEntry";

/**
 * The key positions are kept under for the current entry: the router's, or
 * for a fresh load (which the router leaves `"default"`) an id of our own
 * written into that entry's history state, so Back to it finds it again.
 * `null` when history cannot be read or written.
 */
export function entryKey(routerKey: string): string | null {
  if (routerKey !== UNKEYED) return routerKey;
  try {
    const state: unknown = window.history.state;
    const held = state && typeof state === "object" ? (state as Record<string, unknown>)[ENTRY_ID_FIELD] : undefined;
    if (typeof held === "string") return held;
    const id = `load-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.history.replaceState({ ...(state && typeof state === "object" ? state : {}), [ENTRY_ID_FIELD]: id }, "");
    return id;
  } catch {
    return null;
  }
}

/**
 * Scroll memory for the element `ref` scrolls, per history entry. Every scroll
 * is kept under `name` and the entry's `location.key` (per tab, in
 * sessionStorage, so it survives a reload). `DashboardLayout` uses it on its
 * main area as `"main"`; an app pane that scrolls itself passes its own name.
 * A new path opens at the top; Back or Forward puts it where it was left,
 * retrying while rows render and giving up once the reader scrolls. A
 * query-string change leaves the scroll alone and carries it to the new entry.
 */
export function useScrollRestoration(ref: RefObject<HTMLElement | null>, name: string): void {
  const location = useLocation();
  const navigationType = useNavigationType();
  const keyRef = useRef(location.key);
  const entryRef = useRef<string | null>(null);
  const pathRef = useRef(location.pathname);
  // Set while a restore is under way: the scrolls it causes (clamped short while rows
  // load) are not the reader's and must not overwrite the position being restored.
  const restoringRef = useRef(false);
  // Before paint, so a scroll the new page causes is filed under its own entry.
  useLayoutEffect(() => {
    const moved = keyRef.current !== location.key;
    const samePath = pathRef.current === location.pathname;
    keyRef.current = location.key;
    pathRef.current = location.pathname;
    entryRef.current = entryKey(location.key);
    // A query-only change keeps the scroll but makes a new entry, which would otherwise hold
    // nothing. Not on Back or Forward: that entry has its own position already.
    if (moved && samePath && navigationType !== "POP" && entryRef.current && ref.current) {
      writeScrollPosition(name, entryRef.current, ref.current.scrollTop);
    }
  }, [location.key, location.pathname, name, navigationType, ref]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    // Written at once: browsers already send at most one scroll event a frame, and a
    // deferred write could land after a navigation, under the next entry's key.
    const onScroll = () => {
      if (entryRef.current && !restoringRef.current) writeScrollPosition(name, entryRef.current, node.scrollTop);
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, [name, ref]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const entry = entryRef.current;
    const target = navigationType === "POP" && entry ? (readScrollPositions(name)[entry] ?? 0) : 0;
    node.scrollTo({ top: target, left: 0, behavior: "auto" });
    if (target === 0 || Math.abs(node.scrollTop - target) < 2) return;

    // The page may still be filling in (a lazy route, cached rows rendering), so keep at it a
    // while; any wheel, touch, key or pointer press (a scrollbar drag) hands it back to the reader.
    restoringRef.current = true;
    let frame = 0;
    let tries = 0;
    const stop = () => {
      restoringRef.current = false;
      window.cancelAnimationFrame(frame);
      node.removeEventListener("wheel", stop);
      node.removeEventListener("touchstart", stop);
      node.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
    const step = () => {
      node.scrollTo({ top: target, left: 0, behavior: "auto" });
      tries += 1;
      if (Math.abs(node.scrollTop - target) < 2 || tries >= RESTORE_FRAMES) stop();
      else frame = window.requestAnimationFrame(step);
    };
    node.addEventListener("wheel", stop, { passive: true });
    node.addEventListener("touchstart", stop, { passive: true });
    node.addEventListener("pointerdown", stop, { passive: true });
    window.addEventListener("keydown", stop);
    frame = window.requestAnimationFrame(step);
    return stop;
    // A path change only, as before; the key and type are read as they stand then.
  }, [location.pathname, name, ref]);
}
