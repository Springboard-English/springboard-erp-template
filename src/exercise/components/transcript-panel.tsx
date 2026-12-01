import { useEffect, useRef } from "react";

import { cn } from "../../lib/utils";
import type { DeckRecording } from "../lib/recording-deck";
import { activeCueIndex, cueClock, type TranscriptContent } from "../lib/transcript";
import type { TranscriptCue } from "../types";

import type { RecordingDeckValue } from "./recording-deck";

/**
 * One recording's transcript, drawn inside the player bar when it is
 * expanded (`RecordingBar`). Timed lines light up as they are spoken and stay
 * in view inside their own scroller; pressing one plays the recording from
 * that line, loading it first if needed. Plain text is printed as typed.
 * Only where the deck plays at will: a live sitting has no transcript.
 */
export function TranscriptLines({
  deck,
  recording,
  content,
  className,
}: {
  deck: RecordingDeckValue;
  recording: DeckRecording;
  content: TranscriptContent;
  className?: string;
}) {
  const isActive = deck.active?.id === recording.id;
  const view = isActive ? deck.view : null;
  const cues = content.kind === "timed" ? content.cues : [];
  // Lit only once this recording has been started: before that, nothing is "being said".
  const lit = view && view.phase !== "idle" ? activeCueIndex(cues, view.shown) : -1;

  // A line pressed before its recording was loaded: seek once it plays.
  const pendingRef = useRef<number | null>(null);
  const length = view?.length || recording.durationS;
  useEffect(() => {
    if (pendingRef.current === null || !view || view.phase !== "playing" || length <= 0) return;
    deck.actions.scrub(pendingRef.current / length);
    pendingRef.current = null;
  }, [deck.actions, view, length]);

  const playFrom = (cue: TranscriptCue) => {
    if (!isActive || !view || view.phase === "idle" || view.phase === "error") {
      pendingRef.current = cue.start_s;
      deck.play(recording.id);
      return;
    }
    if (length > 0) deck.actions.scrub(cue.start_s / length);
    if (view.phase === "paused") deck.actions.toggle();
  };

  // The lit line kept in view inside this scroller, never by scrolling the page.
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const line = lit >= 0 ? list?.children[lit] : null;
    if (!list || !(line instanceof HTMLElement)) return;
    const top = line.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + line.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: Math.max(0, top - list.clientHeight / 3), behavior: "smooth" });
    }
  }, [lit]);

  if (content.kind === "plain") {
    return (
      <p className={cn("max-h-[40dvh] overflow-y-auto whitespace-pre-line px-4 py-3 text-sm leading-6", className)}>
        {content.text}
      </p>
    );
  }
  if (content.kind !== "timed") return null;
  return (
    <ol ref={listRef} className={cn("relative max-h-[40dvh] overflow-y-auto py-1", className)}>
      {cues.map((cue, index) => (
        <li key={`${cue.start_s}:${index}`}>
          <button
            type="button"
            onClick={() => playFrom(cue)}
            aria-current={index === lit ? "true" : undefined}
            className={cn(
              "flex w-full items-baseline gap-3 px-4 py-1.5 text-left text-sm leading-6 text-player-foreground/75 transition-colors hover:bg-player-foreground/10",
              index === lit && "bg-player-foreground/15 font-semibold text-player-foreground",
            )}
          >
            <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-player-foreground/50">
              {cueClock(cue.start_s)}
            </span>
            <span className="min-w-0 flex-1">
              {cue.speaker ? <span className="font-bold">{cue.speaker}: </span> : null}
              {cue.text}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
