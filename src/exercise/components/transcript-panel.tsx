import { useCallback, useEffect, useRef } from "react";

import { cn } from "../../lib/utils";
import type { DeckRecording } from "../lib/recording-deck";
import { activeCueIndex, cueClock, type TranscriptContent } from "../lib/transcript";
import type { TimedCue } from "../lib/transcript";

import type { RecordingDeckValue } from "./recording-deck";

/**
 * Play a deck's recording from a point: seek it if it is already loaded,
 * else start it and seek once it is playing. For a press on a transcript line
 * or on where an answer is said.
 */
export function usePlayFrom(deck: RecordingDeckValue | null): (recordingId: string, start: number) => void {
  const pending = useRef<{ id: string; start: number } | null>(null);
  const view = deck?.view ?? null;
  const activeId = deck?.active?.id ?? null;
  useEffect(() => {
    const target = pending.current;
    if (!target || !deck || !view || activeId !== target.id || view.phase !== "playing" || view.length <= 0) return;
    deck.actions.scrub(target.start / view.length);
    pending.current = null;
  }, [deck, view, activeId]);
  return useCallback(
    (recordingId: string, start: number) => {
      if (!deck) return;
      if (activeId !== recordingId || !view || view.phase === "idle" || view.phase === "error") {
        pending.current = { id: recordingId, start };
        deck.play(recordingId);
        return;
      }
      if (view.length > 0) deck.actions.scrub(start / view.length);
      if (view.phase === "paused") deck.actions.toggle();
    },
    [deck, view, activeId],
  );
}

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

  const play = usePlayFrom(deck);
  const playFrom = (cue: TimedCue) => play(recording.id, cue.start_s);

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
              {/* The questions whose answers are heard in this line, numbered as on the paper. */}
              {(deck.answerMoments.get(recording.id) ?? [])
                .filter((moment) => cue.start_s <= moment.startS && moment.startS < cue.end_s)
                .map((moment) => (
                  <span
                    key={moment.n}
                    className="ml-2 inline-flex rounded-full bg-player-foreground/15 px-1.5 text-[11px] font-bold tabular-nums text-player-foreground"
                  >
                    Q{moment.n}
                  </span>
                ))}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
