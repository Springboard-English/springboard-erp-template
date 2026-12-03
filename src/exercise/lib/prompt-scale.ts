import { QUESTION_HEADER, QUESTION_HEADER_INLINE } from "./type-scale";
// How a question stem is set. Every stem is a question header from the
// runner's type scale (`type-scale.ts`): one size and weight on every type,
// however long. `promptDensity` still buckets a stem's length for callers that
// lay it out by length; the classes no longer change with it.
export type PromptDensity = "short" | "medium" | "long";

// Character counts, not word counts: what pushes a stem onto a fourth line is
// its rendered width, and CJK-free English stems track length closely enough.
const MEDIUM_AT = 80;
const LONG_AT = 200;

/**
 * Total the stem's parts and bucket it. Callers pass every piece that renders on
 * the same line — for a gap-fill that is the text before *and* after the blank,
 * since the blank sits between them in one paragraph.
 */
export function promptDensity(
  ...parts: Array<string | null | undefined>
): PromptDensity {
  const length = parts.reduce(
    (total, part) => total + (part?.trim().length ?? 0),
    0,
  );
  if (length <= MEDIUM_AT) return "short";
  if (length <= LONG_AT) return "medium";
  return "long";
}

// Stems made only of text.
const STATIC_CLASS: Record<PromptDensity, string> = {
  short: QUESTION_HEADER,
  medium: QUESTION_HEADER,
  long: QUESTION_HEADER,
};

// Stems with a control (input, word chip) on the baseline need extra leading,
// or the control's border overlaps the line above.
const INLINE_CLASS: Record<PromptDensity, string> = {
  short: QUESTION_HEADER_INLINE,
  medium: QUESTION_HEADER_INLINE,
  long: QUESTION_HEADER_INLINE,
};

/**
 * Tailwind classes for a question stem. `inline` is for stems that embed a
 * control in the sentence (gap-fill, word bank); `static` for plain text.
 */
export function promptTextClass(
  density: PromptDensity,
  variant: "static" | "inline" = "static",
): string {
  return variant === "inline" ? INLINE_CLASS[density] : STATIC_CLASS[density];
}
