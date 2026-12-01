import { describe, expect, it } from "vitest";

import { activeCueIndex, answerEvidence, answerMoments, cueClock, transcriptContent } from "./transcript";

const cues = [
  { start_s: 0.5, end_s: 2, text: "Good morning." },
  { start_s: 2, end_s: 4, text: "Hi, Anna." },
  { start_s: 6, end_s: 8, text: "Shall we start?" },
];

describe("activeCueIndex", () => {
  it("is -1 before the first line", () => {
    expect(activeCueIndex(cues, 0.2)).toBe(-1);
  });
  it("lights the line being spoken, and the next from its start", () => {
    expect(activeCueIndex(cues, 1)).toBe(0);
    expect(activeCueIndex(cues, 2)).toBe(1);
  });
  it("keeps the last line lit through a pause and past the end", () => {
    expect(activeCueIndex(cues, 5)).toBe(1);
    expect(activeCueIndex(cues, 99)).toBe(2);
  });
  it("is -1 with no lines", () => {
    expect(activeCueIndex([], 3)).toBe(-1);
  });
});

describe("cueClock", () => {
  it("prints minutes and seconds, and hours past an hour", () => {
    expect(cueClock(0)).toBe("0:00");
    expect(cueClock(75.9)).toBe("1:15");
    expect(cueClock(3725)).toBe("1:02:05");
  });
});

describe("transcriptContent", () => {
  it("prefers timed lines, then text, then nothing", () => {
    expect(transcriptContent({ transcript: "x", transcript_cues: cues }).kind).toBe("timed");
    expect(transcriptContent({ transcript: " Hello ", transcript_cues: [] })).toEqual({ kind: "plain", text: "Hello" });
    expect(transcriptContent({ transcript: "  " }).kind).toBe("none");
    expect(transcriptContent({}).kind).toBe("none");
  });
});

describe("answerEvidence", () => {
  it("places each question's evidence on its recording with the line said then", () => {
    const cues = [
      { start_s: 0, end_s: 2, text: "Half the oxygen." },
      { start_s: 2, end_s: 4, text: "Also here." },
    ];
    const map = answerEvidence(
      [
        { exercise_key: "q2", evidence: [{ recording_key: "r1", start_s: 2.5 }, { recording_key: "gone", start_s: 1 }] },
        { exercise_key: "q3", evidence: [{ recording_key: "r1", start_s: 9 }] },
        { exercise_key: "q1", evidence: null },
      ],
      [{ id: "r1", title: "Part 1", cues }],
    );
    expect(map.get("q2")).toEqual([{ recordingId: "r1", recordingTitle: "Part 1", startS: 2.5, quote: "Also here." }]);
    expect(map.get("q3")?.[0].quote).toBeNull();
    expect(map.has("q1")).toBe(false);
  });
});

describe("answerMoments", () => {
  it("groups the moments by recording with the questions' numbers", () => {
    const evidence = new Map([
      ["q2", [{ recordingId: "r1", recordingTitle: "", startS: 3, quote: null }]],
      ["q9", [{ recordingId: "r1", recordingTitle: "", startS: 5, quote: null }]],
    ]);
    expect(answerMoments(evidence, new Map([["q2", 2]])).get("r1")).toEqual([{ startS: 3, n: 2 }]);
  });
});

describe("transcriptContent with untimed lines", () => {
  it("prints lines without times as text", () => {
    expect(transcriptContent({ transcript_cues: [{ text: "One" }, { text: "Two" }] })).toEqual({
      kind: "plain",
      text: "One\nTwo",
    });
  });
});
