import { useLayoutEffect, type RefObject } from "react";

/** The gap kept between a popup and the edge it would otherwise touch, in px. */
const EDGE = 12;

/** The box a popup is visible in: the viewport cut down by every clipping ancestor. */
interface VisibleBox {
  left: number;
  right: number;
  bottom: number;
}

/** The viewport, narrowed by each ancestor of `el` that clips its overflow. */
function visibleBox(el: HTMLElement): VisibleBox {
  const box = { left: 0, right: document.documentElement.clientWidth || window.innerWidth, bottom: window.innerHeight };
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    box.left = Math.max(box.left, rect.left);
    box.right = Math.min(box.right, rect.right);
    box.bottom = Math.min(box.bottom, rect.bottom);
  }
  return box;
}

/**
 * Keeps an open popup wholly on screen: nudges it sideways back inside the
 * viewport and any clipping ancestor, moves it down below `anchorRef` if it
 * would cover it, and caps its height at the room left beneath. Its own CSS
 * places it first; this only corrects. Re-checked on resize and when the
 * popup's content changes size.
 */
export function useKeepInView(open: boolean, popupRef: RefObject<HTMLElement | null>, anchorRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const popup = popupRef.current;
    if (!open || !popup) return;
    const place = () => {
      // Measure where the CSS alone puts it, then correct from there.
      popup.style.marginLeft = "";
      popup.style.marginTop = "";
      popup.style.maxHeight = "";
      const rect = popup.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const box = visibleBox(popup);
      const style = getComputedStyle(popup);
      let dx = 0;
      if (rect.right > box.right - EDGE) dx = box.right - EDGE - rect.right;
      if (rect.left + dx < box.left + EDGE) dx = box.left + EDGE - rect.left;
      if (dx) popup.style.marginLeft = `${parseFloat(style.marginLeft) + dx}px`;
      const anchorBottom = anchorRef.current?.getBoundingClientRect().bottom ?? rect.top;
      const dy = Math.max(0, anchorBottom + 8 - rect.top);
      if (dy) popup.style.marginTop = `${parseFloat(style.marginTop) + dy}px`;
      const room = box.bottom - EDGE - (rect.top + dy);
      const cap = parseFloat(style.maxHeight);
      if (room > 0 && !(cap <= room)) popup.style.maxHeight = `${room}px`;
    };
    place();
    window.addEventListener("resize", place);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => place());
    observer?.observe(popup);
    return () => {
      window.removeEventListener("resize", place);
      observer?.disconnect();
    };
  }, [open, popupRef, anchorRef]);
}
