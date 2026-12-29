// When each recording of a sitting may play, by recording key: the room's
// windows on a class run (the teacher's Play and Stop) and the student's own on
// a share room. The live stream pushes the room's; this also reads them back
// from the API, because a push the page missed is never sent again, and without
// it the student sits in silence with nothing to press.
import { useCallback, useEffect, useRef, useState } from "react";

import { mergeRoomWindows, type WindowTimes } from "../lib/media-window";
import { listRecordingWindows } from "./api";

type Windows = Record<string, WindowTimes>;

/** How often a class run's page reads the room's windows back, on average. */
export const WINDOW_CHECK_MS = 10_000;

/**
 * How long a read after the first may take before it is dropped. Under the shortest wait, so
 * timed reads keep their pace on a slow connection and never overlap.
 */
export const WINDOW_READ_TIMEOUT_MS = 7_000;

/**
 * The wait before the next read: 7.5 to 12.5 seconds, so a room that joined
 * together does not ask together. `random` is in [0, 1).
 */
export function windowCheckDelay(random: number): number {
  return WINDOW_CHECK_MS * (0.75 + random / 2);
}

export interface RecordingWindows {
  roomWindows: Windows;
  ownWindows: Windows;
  /** Merge windows the stream pushed. */
  applyRoomWindows: (pushed: Windows) => void;
  /** Record the window this student's own Play opened. */
  openOwnWindow: (recordingKey: string, window: WindowTimes) => void;
  /** Read the windows now: the stream connected, or may have dropped a push. */
  checkWindows: () => void;
}

/**
 * Reads once per attempt, so a refresh mid-clip joins at the room's offset, and
 * while `watching` keeps reading on a spread-out timer. A failed read changes
 * nothing on screen; the next one tries again.
 */
export function useRecordingWindows(
  sessionKey: string | undefined,
  participantKey: string | undefined,
  watching: boolean,
): RecordingWindows {
  const [roomWindows, setRoomWindows] = useState<Windows>({});
  const [ownWindows, setOwnWindows] = useState<Windows>({});
  // Ends the reads of the attempt on screen when it is left.
  const attemptRef = useRef<AbortController | null>(null);

  const applyRoomWindows = useCallback((pushed: Windows) => {
    setRoomWindows((current) => mergeRoomWindows(current, pushed));
  }, []);

  const openOwnWindow = useCallback((recordingKey: string, window: WindowTimes) => {
    setOwnWindows((current) => ({ ...current, [recordingKey]: window }));
  }, []);

  // The read on joining (`quiet` false) waits as long as it takes and renews the
  // session if it must: homework and public links have no later one to put a
  // clip under way back. The ones after it are dropped when slow or refused.
  // `until` drops the read when it aborts.
  const readWindows = useCallback(async (quiet: boolean, until: AbortSignal | undefined) => {
    if (!sessionKey || !participantKey || !until || until.aborted) return;
    const read = new AbortController();
    const drop = () => read.abort();
    until.addEventListener("abort", drop);
    const timeout = quiet ? window.setTimeout(drop, WINDOW_READ_TIMEOUT_MS) : undefined;
    try {
      const windows = await listRecordingWindows(sessionKey, participantKey, { signal: read.signal, quiet });
      const own: Windows = {};
      const room: Windows = {};
      for (const w of windows) {
        (w.room ? room : own)[w.recording_key] = {
          startedAt: w.started_at,
          endsAt: w.ends_at,
          stoppedAt: w.stopped_at,
        };
      }
      setRoomWindows((current) => mergeRoomWindows(current, room));
      // One play each, so a window already held is never replaced.
      setOwnWindows((current) =>
        Object.keys(own).every((key) => key in current) ? current : { ...own, ...current },
      );
    } catch {
      // Never interrupt a test over this read.
    } finally {
      window.clearTimeout(timeout);
      until.removeEventListener("abort", drop);
    }
  }, [sessionKey, participantKey]);

  const checkWindows = useCallback(() => void readWindows(true, attemptRef.current?.signal), [readWindows]);

  useEffect(() => {
    const attempt = new AbortController();
    attemptRef.current = attempt;
    void readWindows(false, attempt.signal);
    return () => attempt.abort();
  }, [readWindows]);

  // Each wait starts with a read, not after it, so a slow one does not put off the next.
  useEffect(() => {
    if (!watching) return;
    // Handing in ends the watch, and with it a read still out or waiting out a 429.
    const watch = new AbortController();
    let id: number | undefined;
    const next = () => {
      id = window.setTimeout(() => {
        next();
        void readWindows(true, watch.signal);
      }, windowCheckDelay(Math.random()));
    };
    next();
    return () => {
      window.clearTimeout(id);
      watch.abort();
    };
  }, [watching, readWindows]);

  return { roomWindows, ownWindows, applyRoomWindows, openOwnWindow, checkWindows };
}
