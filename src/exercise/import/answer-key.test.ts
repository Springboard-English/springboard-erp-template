import { describe, expect, it } from "vitest";

import { answerKeyError, draftToAnswerKey, type AnswerKeyDraft } from "./answer-key";

const t = (_key: string, fallback: string) => fallback;

/** An error-correction draft with `answers` as its accepted corrections. */
const draft = (answers: string[]): AnswerKeyDraft => ({
  kind: "error-correction",
  errorWord: "but",
  errorOffset: 4,
  answers,
  partialCredit: false,
});

describe("an error correction's delete sign", () => {
  it("saves a key of only \"\", the delete sign", () => {
    expect(answerKeyError(draft([""]), t as never)).toBeNull();
    expect(draftToAnswerKey(draft([""]))).toMatchObject({ accepted_answers: [""] });
  });

  it("keeps \"\" beside a word and drops a row of only spaces", () => {
    expect(draftToAnswerKey(draft(["", " has ", "  "]))).toMatchObject({ accepted_answers: ["", "has"] });
  });

  it("refuses a key of only spaces", () => {
    expect(answerKeyError(draft(["  "]), t as never)).not.toBeNull();
  });
});
