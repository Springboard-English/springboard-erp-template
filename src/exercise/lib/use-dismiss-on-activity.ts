import { useEffect, useRef, type RefObject } from "react";

// How long after opening a scroll starts to count. A page change scrolls the
// runner back to its top by itself, which must not close the popup it opened.
export const SCROLL_ARM_MS = 600;

/**
 * Calls `onClose` while `open` on the first sign the student has moved on: a
 * press, a key, a wheel turn, a touch drag or a scroll anywhere outside `ref`.
 * Mouse movement alone doesn't count. Activity inside `ref` (the bar's toggle,
 * a long popup's own scroll) is left to the element itself.
 */
export function useDismissOnActivity(open: boolean, onClose: () => void, ref: RefObject<HTMLElement | null>): void {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target;
      return !(target instanceof Node && ref.current?.contains(target));
    };
    const onActivity = (event: Event) => {
      // Escape closes it even from the bar's own toggle, where focus stays after a reopen.
      if (outside(event) || (event instanceof KeyboardEvent && event.key === "Escape")) close.current();
    };
    const opened = Date.now();
    const onScroll = (event: Event) => {
      if (Date.now() - opened >= SCROLL_ARM_MS) onActivity(event);
    };
    const active = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const type of active) window.addEventListener(type, onActivity, { capture: true, passive: true });
    // Scroll doesn't bubble, so a scrolling pane is only heard in the capture phase.
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      for (const type of active) window.removeEventListener(type, onActivity, { capture: true });
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [open, ref]);
}
