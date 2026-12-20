import type { RunPart } from "./api";
import { partClockState } from "./timed-part-gates";

// A timed part, once opened, holds the student until its clock runs out: no
// page, question or review outside it. Leaving one mid-clock is how a speaking
// part was lost, since its recording starts by itself only on its own page.

/** The opened timed part whose clock is still running at `nowMs`, if any. */
export function runningTimedPart(parts: RunPart[], nowMs: number): RunPart | null {
  return (
    parts.find((part) => {
      const state = partClockState(part, nowMs);
      return state !== null && state.stage !== "over";
    }) ?? null
  );
}

/**
 * Whether a page may be shown while `locked` runs: every question on it is in
 * that part. Pages past the loaded paper (a part's gate, the review) never are.
 */
export function pageInLockedPart(
  locked: RunPart | null,
  nodeIds: string[] | undefined,
  partOf: (nodeId: string) => string | null | undefined,
): boolean {
  if (!locked) return true;
  if (!nodeIds?.length) return false;
  return nodeIds.every((id) => partOf(id) === locked.part_key);
}
