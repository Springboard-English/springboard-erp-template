import type { AnswerEvidenceRef, TranscriptCue } from "../types";

// Reading a timed transcript against a playing clip. Pure, so the rules are
// tested without an <audio> element.

/**
 * The cue being spoken at `seconds`, as an index, or -1 before the first.
 *
 * Between two cues the earlier stays lit, so the highlight doesn't blink off
 * during a pause; past the last it stays on the last.
 */
export function activeCueIndex(cues: readonly TimedCue[], seconds: number): number {
  let found = -1;
  for (let i = 0; i < cues.length; i += 1) {
    if (cues[i].start_s > seconds) break;
    found = i;
  }
  return found;
}

/** A cue's start as the transcript prints it: `m:ss`, or `h:mm:ss` past an hour. */
export function cueClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** What a recording's transcript has to show: timed lines, else plain text, else nothing. */
export type TranscriptContent =
  | { kind: "timed"; cues: TimedCue[] }
  | { kind: "plain"; text: string }
  | { kind: "none" };

/** A line that carries its times. */
export type TimedCue = TranscriptCue & { start_s: number; end_s: number };

/** Whether a line carries its times. */
export function isTimed(cue: TranscriptCue): cue is TimedCue {
  return typeof cue.start_s === "number" && typeof cue.end_s === "number";
}

/**
 * Which form of a recording's transcript to draw: its lines timed when every
 * one is, else their text (a teacher's lines not yet timed), else the plain
 * transcript an older API sends.
 */
export function transcriptContent(recording: {
  transcript?: string | null;
  transcript_cues?: TranscriptCue[] | null;
}): TranscriptContent {
  const cues = recording.transcript_cues ?? [];
  if (cues.length > 0 && cues.every(isTimed)) return { kind: "timed", cues: cues as TimedCue[] };
  const text = cues.length > 0 ? cues.map((cue) => cue.text).join("\n") : recording.transcript?.trim();
  return text ? { kind: "plain", text } : { kind: "none" };
}

/** Where one question's answer is heard: the recording, the moment, and the line said then. */
export interface AnswerEvidence {
  recordingId: string;
  recordingTitle: string;
  startS: number;
  /** The timed line spoken at that moment, when the transcript has one. */
  quote: string | null;
}

/**
 * Each question's evidence (from its released result) placed against the run's
 * recordings: which recording, when, and the line said then. A recording the
 * run doesn't play is left out.
 */
export function answerEvidence(
  items: readonly { exercise_key: string; evidence?: AnswerEvidenceRef[] | null }[],
  recordings: readonly { id: string; title: string; cues: readonly TranscriptCue[] }[],
): Map<string, AnswerEvidence[]> {
  const byId = new Map(recordings.map((r) => [r.id, r]));
  const out = new Map<string, AnswerEvidence[]>();
  for (const item of items) {
    const list = (item.evidence ?? []).flatMap((ref) => {
      const recording = byId.get(ref.recording_key);
      if (!recording) return [];
      const line = recording.cues.filter(isTimed).find((c) => c.start_s <= ref.start_s && ref.start_s < c.end_s);
      return [{ recordingId: recording.id, recordingTitle: recording.title, startS: ref.start_s, quote: line?.text ?? null }];
    });
    if (list.length > 0) out.set(item.exercise_key, list);
  }
  return out;
}

/** Per recording, the moments questions' answers are heard and the question numbers, for the transcript's tags. */
export function answerMoments(
  evidence: ReadonlyMap<string, AnswerEvidence[]>,
  questionNumbers: ReadonlyMap<string, number>,
): Map<string, { startS: number; n: number }[]> {
  const out = new Map<string, { startS: number; n: number }[]>();
  for (const [key, list] of evidence) {
    const n = questionNumbers.get(key);
    if (n === undefined) continue;
    for (const item of list) out.set(item.recordingId, [...(out.get(item.recordingId) ?? []), { startS: item.startS, n }]);
  }
  return out;
}
