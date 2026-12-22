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

/**
 * Scroll memory for the element `ref` scrolls, per history entry. Every scroll
 * is kept under `name` and the entry's `location.key` (per tab, in
 * sessionStorage, so it survives a reload). `DashboardLayout` uses it on its
 * main area as `"main"`; an app pane that scrolls itself passes its own name. A new page opens at the top; Back or Forward to an entry
 * puts it back where it was left, retrying for a moment while the page's rows
 * render, and giving up as soon as the reader scrolls. Only a path change
 * moves the scroll, as before: a query-string change leaves it alone.
 */
export function useScrollRestoration(ref: RefObject<HTMLElement | null>, name: string): void {
  const location = useLocation();
  const navigationType = useNavigationType();
  const keyRef = useRef(location.key);
  // Before paint, so a scroll the new page causes is filed under its own entry.
  useLayoutEffect(() => {
    keyRef.current = location.key;
  }, [location.key]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let pending = 0;
    const onScroll = () => {
      if (pending) return;
      pending = window.requestAnimationFrame(() => {
        pending = 0;
        writeScrollPosition(name, keyRef.current, node.scrollTop);
      });
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      node.removeEventListener("scroll", onScroll);
      window.cancelAnimationFrame(pending);
    };
  }, [name, ref]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const target = navigationType === "POP" ? (readScrollPositions(name)[location.key] ?? 0) : 0;
    node.scrollTo({ top: target, left: 0, behavior: "auto" });
    if (target === 0) return;

    // The page may still be filling in (a lazy route, cached rows rendering), so keep at it a while.
    let frame = 0;
    let tries = 0;
    const stop = () => {
      window.cancelAnimationFrame(frame);
      node.removeEventListener("wheel", stop);
      node.removeEventListener("touchstart", stop);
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
    window.addEventListener("keydown", stop);
    frame = window.requestAnimationFrame(step);
    return stop;
    // A path change only, as before; the key and type are read as they stand then.
  }, [location.pathname, name, ref]);
}
