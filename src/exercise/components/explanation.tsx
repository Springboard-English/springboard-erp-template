import { Suspense, lazy, type ReactNode } from "react";
import { Lightbulb } from "lucide-react";

import { cn } from "../../lib/utils";

// Lazy so `react-markdown` stays out of the package's import graph.
const ExplanationMarkdown = lazy(() => import("./explanation-markdown"));

// Why the answer is what it is, shown once the score is out, for every question
// type that carries one.
//
// **It is never rendered in practice mode.** The explanation gives the answer
// away, which is why the API strips it out of the live question payload
// (`build_student_exercise_response`) and releases it with the gated result
// instead. This component only ever has something to draw once that has
// happened; the `mode` guard is the second lock, so a future caller that passes
// a teacher-side node into a student screen still can't leak it.
//
// `children` adds to the same box: in review, where in the recording the
// answer is said, so a question's answer reasoning stays in one place.
export function Explanation({
  text,
  mode,
  className,
  children,
}: {
  text: string | undefined;
  mode?: "practice" | "review" | "result";
  className?: string;
  children?: ReactNode;
}) {
  if ((!text && !children) || mode === "practice") return null;
  return (
    <div
      className={cn(
        "mt-5 flex items-start gap-2.5 rounded-2xl bg-success-bg p-4 text-sm font-semibold text-mint-700",
        className,
      )}
    >
      <Lightbulb className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        {text ? (
          <Suspense fallback={<p className="whitespace-pre-line">{text}</p>}>
            <ExplanationMarkdown text={text} />
          </Suspense>
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** The explanation off any node whose content shape carries one. */
export function explanationOf(content: unknown): string | undefined {
  if (!content || typeof content !== "object") return undefined;
  const value = (content as { explanation?: unknown }).explanation;
  return typeof value === "string" && value.trim() ? value : undefined;
}
