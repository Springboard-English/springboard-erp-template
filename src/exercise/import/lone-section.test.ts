import { describe, expect, it } from "vitest";

import type { ExtractedCollection } from "./api";
import { foldLoneSections } from "./lone-section";

function c(over: Partial<ExtractedCollection> & { ref: string; kind: "part" | "section" }): ExtractedCollection {
  return { parent_ref: null, title: null, instruction: null, passage_title: null, passage: null, info: null, position: null, ...over };
}

describe("foldLoneSections", () => {
  it("saves a part's one cloze on the part itself", () => {
    const part = c({ ref: "p1", kind: "part", title: "Part 2", instruction: "Fill each gap." });
    const cloze = c({ ref: "s1", kind: "section", parent_ref: "p1", instruction: "ONE word only.", passage: ["A {gap} b."], info: { layout: "cloze" } });
    const [fold] = foldLoneSections([part, cloze], new Set(["p1", "s1"]), new Set());
    expect(fold.sectionRef).toBe("s1");
    expect(fold.part).toMatchObject({
      ref: "p1",
      title: "Part 2",
      instruction: "Fill each gap.\nONE word only.",
      passage: ["A {gap} b."],
      info: { layout: "cloze" },
    });
  });

  it("keeps a reading article on the part when its one run has no text", () => {
    const part = c({ ref: "p1", kind: "part", passage: ["An article."] });
    const run = c({ ref: "s1", kind: "section", parent_ref: "p1" });
    const [fold] = foldLoneSections([part, run], new Set(["p1", "s1"]), new Set());
    expect(fold.part.passage).toEqual(["An article."]);
  });

  it("leaves real sub-parts, an article beside a summary, topic pools and loose questions alone", () => {
    const keep = new Set(["p1", "s1", "s2", "p2", "s3", "p3", "s4", "p4", "s5"]);
    const cols = [
      c({ ref: "p1", kind: "part" }),
      c({ ref: "s1", kind: "section", parent_ref: "p1" }),
      c({ ref: "s2", kind: "section", parent_ref: "p1" }),
      c({ ref: "p2", kind: "part", passage: ["Article."] }),
      c({ ref: "s3", kind: "section", parent_ref: "p2", passage: ["Summary {gap}."] }),
      c({ ref: "p3", kind: "part" }),
      c({ ref: "s4", kind: "section", parent_ref: "p3", info: { layout: "topic-pool" } }),
      c({ ref: "p4", kind: "part" }),
      c({ ref: "s5", kind: "section", parent_ref: "p4" }),
    ];
    expect(foldLoneSections(cols, keep, new Set(["p4"]))).toEqual([]);
  });
});
