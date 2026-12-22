// Asks for the microphone before a speaking part's clock starts.
//
// The browser's permission prompt takes the page out of fullscreen and away
// from focus, which the runner answers with its fullscreen and privacy screens.
// Raised mid-part, by the take that starts itself when preparation ends, it cost
// students the part: the screen looked like the test had ended and the clock ran
// on. Asked here, from the Open Part press, the prompt comes and goes while the
// part is still closed, and the take later finds the permission already given.

export type MicrophoneCheck = "ok" | "blocked" | "missing" | "failed";

/** Opens the microphone once and lets it go straight away; what came of it. */
export async function checkMicrophone(
  media: Pick<MediaDevices, "getUserMedia"> | undefined = globalThis.navigator?.mediaDevices,
): Promise<MicrophoneCheck> {
  if (!media?.getUserMedia) return "failed";
  try {
    const stream = await media.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return "ok";
  } catch (cause) {
    const name = cause instanceof DOMException || cause instanceof Error ? cause.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") return "blocked";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
    return "failed";
  }
}

/** Whether opening this part needs the microphone: it holds a speaking question. */
export function partNeedsMicrophone(part: { questions: { type: string }[] }): boolean {
  return part.questions.some((question) => question.type === "speaking");
}
