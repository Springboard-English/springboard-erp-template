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
  // The attempt now on screen, so a read that lands after a change is dropped.
  const attemptRef = useRef<string | undefined>(undefined);

  const applyRoomWindows = useCallback((pushed: Windows) => {
    setRoomWindows((current) => mergeRoomWindows(current, pushed));
  }, []);

  const openOwnWindow = useCallback((recordingKey: string, window: WindowTimes) => {
    setOwnWindows((current) => ({ ...current, [recordingKey]: window }));
  }, []);

  const readWindows = useCallback(async () => {
    if (!sessionKey || !participantKey) return;
    try {
      const windows = await listRecordingWindows(sessionKey, participantKey);
      if (attemptRef.current !== participantKey) return;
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
    }
  }, [sessionKey, participantKey]);

  const checkWindows = useCallback(() => void readWindows(), [readWindows]);

  useEffect(() => {
    attemptRef.current = participantKey;
    checkWindows();
    return () => {
      attemptRef.current = undefined;
    };
  }, [participantKey, checkWindows]);

  // Each wait starts when the last read is back, so a slow API is never asked twice at once.
  useEffect(() => {
    if (!watching) return;
    let id: number | undefined;
    let stopped = false;
    const next = () => {
      id = window.setTimeout(async () => {
        await readWindows();
        if (!stopped) next();
      }, windowCheckDelay(Math.random()));
    };
    next();
    return () => {
      stopped = true;
      window.clearTimeout(id);
    };
  }, [watching, readWindows]);

  return { roomWindows, ownWindows, applyRoomWindows, openOwnWindow, checkWindows };
}
