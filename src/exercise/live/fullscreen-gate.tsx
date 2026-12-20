import { CircleAlert, Maximize, Mic } from "lucide-react";

import { Button } from "../../exports";
import { useStableI18n } from "./i18n";
import type { MicrophoneCheck } from "./microphone-check";

// A blocking overlay that keeps the live-session runner in fullscreen. It is
// shown whenever the exam is active but the browser is not fullscreen — both to
// start the test (first entry) and to pull the student back after they press
// Esc. It cannot enter fullscreen on its own: the button click is the user
// gesture the Fullscreen API requires.
//
// This is the enforcement half of proctoring's fullscreen tracking: leaving is
// already recorded for the teacher (use-proctoring.ts), and this makes the
// student return before they can carry on.
//
// On a paper with a speaking part, the first press asks for the microphone
// (`asksMicrophone`), so the browser's prompt comes before the test, not inside it.
export function FullscreenGate({
  started,
  onEnter,
  asksMicrophone = false,
  micRefusal = null,
}: {
  /** True once the student has been in fullscreen — so a re-entry reads as one. */
  started: boolean;
  onEnter: () => void;
  /** The next press asks for the microphone first. */
  asksMicrophone?: boolean;
  /** What the browser said when the microphone was refused, to explain on the gate. */
  micRefusal?: MicrophoneCheck | null;
}) {
  const { t } = useStableI18n();
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/95 backdrop-blur-sm">
      <div className="w-full max-w-sm space-y-6 px-8 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-rose-100 text-rose-700">
          <Maximize className="size-7" />
        </span>
        <div className="space-y-1">
          <p className="text-lg font-extrabold text-foreground">
            {started
              ? t("exercise.live.fullscreen.return", "Return to fullscreen")
              : t("exercise.live.fullscreen.title", "This test runs in fullscreen")}
          </p>
          <p className="text-sm font-semibold text-muted-foreground">
            {started
              ? t("exercise.live.fullscreen.leftBody", "You left fullscreen. Your test is still running and your answers are saved. Re-enter to continue. Leaving the test is recorded.")
              : t("exercise.live.fullscreen.body", "Fullscreen keeps the test distraction-free. Your answers are saved as you go.")}
          </p>
          {asksMicrophone ? (
            <p className="text-sm font-bold text-foreground">
              {t("exercise.live.fullscreen.micAsk", "This test has a speaking part. Your browser will ask for the microphone first: choose Allow.")}
            </p>
          ) : null}
          {micRefusal ? (
            <p className="flex items-center justify-center gap-2 text-sm font-bold text-destructive" role="alert">
              <CircleAlert className="size-4 shrink-0" />
              {micRefusal === "blocked"
                ? t("exercise.live.fullscreen.micBlocked", "The microphone is blocked. Allow it from the icon in the address bar before the speaking part.")
                : micRefusal === "missing"
                  ? t("exercise.live.fullscreen.micMissing", "No microphone was found. Connect one before the speaking part.")
                  : t("exercise.live.fullscreen.micFailed", "The microphone couldn't be opened. It will be asked for again at the speaking part.")}
            </p>
          ) : null}
        </div>
        <Button size="lg" className="w-full" onClick={onEnter}>
          {asksMicrophone ? <Mic className="size-4" /> : <Maximize className="size-4" />}
          {asksMicrophone
            ? t("exercise.live.fullscreen.micEnter", "Allow Microphone & Begin")
            : started
            ? t("exercise.live.fullscreen.returnButton", "Return to Fullscreen")
            : t("exercise.live.fullscreen.enter", "Enter Fullscreen & Begin")}
        </Button>
      </div>
    </div>
  );
}
