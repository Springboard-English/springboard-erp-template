import { useEffect, useState } from "react";

/**
 * Scrolls a question into view after an explicit jump to it. A page can hold a
 * whole part, so turning to the question's page can leave it below the fold.
 * Returns `jump(nodeId)`; call it alongside the page change. Only a jump
 * scrolls: ordinary page turns keep the shell's own scroll to the top.
 */
export function useJumpScroll(): (nodeId: string) => void {
  // A fresh object per jump, so a second jump to the same question scrolls again.
  const [target, setTarget] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!target) return;
    // After the shell's own scroll reset for the new page.
    const frame = window.requestAnimationFrame(() => {
      document
        .querySelector(`[data-question-id="${CSS.escape(target.id)}"]`)
        ?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [target]);
  return (nodeId: string) => setTarget({ id: nodeId });
}
