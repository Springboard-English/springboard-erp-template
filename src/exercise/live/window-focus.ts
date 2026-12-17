// The exam window's focus, counting a frame the page shows (the student's
// essay Doc) as the page: clicking into it blurs the window but leaves the exam.
// Once focus is inside a frame the page hears nothing more, so leaving from
// there is caught by reading `document.hasFocus()` each second instead.

const FRAME_POLL_MS = 1000;

/** Whether the exam holds the student: the tab is shown and focus is in the page or a frame in it. */
export function examHasFocus(): boolean {
  return !document.hidden && document.hasFocus();
}

/**
 * Calls `onChange` on each focus edge of the exam window (it may call it with
 * nothing changed), including a leave or return made while focus sits in a
 * frame. Returns the cleanup.
 */
export function watchExamFocus(onChange: () => void): () => void {
  let poll: number | undefined;
  const check = () => {
    onChange();
    const inFrame = document.activeElement instanceof HTMLIFrameElement;
    if (inFrame && poll === undefined) poll = window.setInterval(check, FRAME_POLL_MS);
    if (!inFrame && poll !== undefined) {
      window.clearInterval(poll);
      poll = undefined;
    }
  };
  // During the blur event focus has not reached the frame yet; read it once it has.
  const onBlur = () => window.setTimeout(check, 0);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", check);
  return () => {
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", check);
    if (poll !== undefined) window.clearInterval(poll);
  };
}
