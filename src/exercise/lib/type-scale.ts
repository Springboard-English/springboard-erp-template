// The runner's type scale, one class string per role, so a passage, a header
// or a marker reads the same on every question type.

/** Passage text: 16px, justified, normal ink, 28px lines. */
export const PASSAGE_TEXT = "text-base leading-7 text-justify text-foreground";

/** Passage text with inline blanks, gaps or chips in its lines: 38px lines. */
export const PASSAGE_TEXT_INLINE = "text-base leading-[38px] text-justify text-foreground";

/** A question's header (prompt, statement, matched item): 16px semibold, 26px lines. */
export const QUESTION_HEADER = "text-base font-semibold leading-[26px]";

/** A question's header with a blank or control inside the sentence. */
export const QUESTION_HEADER_INLINE = "text-base font-semibold leading-[38px]";

/** An option's label: 14px regular, a step under the question header. */
export const OPTION_TEXT = "text-sm font-normal";

/** A passage card's title: as big as a question header. */
export const PASSAGE_TITLE = "text-base font-semibold";

/** A section marker over a block ("Headings", "Click the mistakes…"): 12px bold grey. */
export const SECTION_MARKER = "text-xs font-bold text-muted-foreground";

/** A number chip's digits: 12px extrabold. */
export const NUMBER_CHIP_TEXT = "text-xs font-extrabold";
