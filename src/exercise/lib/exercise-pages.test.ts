import { describe, expect, it } from "vitest";

import type { CollectionStub } from "../types";
import { buildPages, pageLayout } from "./exercise-pages";
import type { ExerciseNode } from "./exercises";

// The live runner and the teacher preview both page and lay out through these,
// so a change here changes what a student sits AND what the teacher checked it
// against.

function stub(over: Partial<CollectionStub> = {}): CollectionStub {
  return {
    appsheet_key: "sec-1",
    kind: "section",
    title: null,
    instruction: null,
    passage_title: null,
    passage: null,
    info: null,
    parent: null,
    ...over,
  };
}

function mcq(id: string): ExerciseNode {
  return {
    id,
    type: "mcq",
    skillTag: "reading",
    title: "",
    instruction: "",
    points: 1,
    content: { prompt: "p", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }] },
  } as ExerciseNode;
}

function gap(id: string): ExerciseNode {
  return {
    id,
    type: "gap-filling",
    skillTag: "vocab-grammar",
    title: "",
    instruction: "",
    points: 1,
    content: { before: "She has", after: "finished." },
  } as ExerciseNode;
}

function shortAnswer(id: string): ExerciseNode {
  return {
    id,
    type: "short-answer",
    skillTag: "reading",
    title: "",
    instruction: "",
    points: 1,
    // A prompt and a place to type — a short answer has no blank to sit either
    // side of, so it carries no before/after at all.
    content: { prompt: "Why did the company close?" },
  } as ExerciseNode;
}

function rewriting(id: string): ExerciseNode {
  return {
    id,
    type: "rewriting",
    skillTag: "vocab-grammar",
    title: "",
    instruction: "",
    points: 1,
    content: { before: "Rewrite using DESPITE: It rained, but we went.", after: "" },
  } as ExerciseNode;
}

function errorCorrection(id: string): ExerciseNode {
  return {
    id,
    type: "error-correction",
    skillTag: "vocab-grammar",
    title: "",
    instruction: "",
    points: 1,
    content: { sentence: "She have been here." },
  } as ExerciseNode;
}

function pagesOf(nodes: ExerciseNode[], stubs: Record<string, CollectionStub | null>) {
  return buildPages(nodes, new Map(Object.entries(stubs)));
}

describe("buildPages", () => {
  it("puts a whole section on one page", () => {
    const nodes = [mcq("a"), mcq("b"), mcq("c")];
    const section = stub();
    const pages = pagesOf(nodes, { a: section, b: section, c: section });
    expect(pages).toHaveLength(1);
    expect(pages[0].nodeIndices).toEqual([0, 1, 2]);
  });

  it("gives a standalone question its own page", () => {
    const nodes = [mcq("a"), mcq("b")];
    const pages = pagesOf(nodes, { a: null, b: null });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1]]);
  });

  it("puts a plain part's loose questions on one page", () => {
    const part = stub({ kind: "part", appsheet_key: "part-1" });
    const pages = pagesOf([mcq("a"), gap("b"), shortAnswer("c")], { a: part, b: part, c: part });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0, 1, 2]]);
    expect(pages[0].stub).toBe(part);
  });

  it("starts a new page when the part changes", () => {
    const one = stub({ kind: "part", appsheet_key: "part-1" });
    const two = stub({ kind: "part", appsheet_key: "part-2" });
    const pages = pagesOf([mcq("a"), mcq("b"), mcq("c")], { a: one, b: two, c: two });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1, 2]]);
  });

  it("keeps an essay or speaking question in a part on its own page", () => {
    const part = stub({ kind: "part", appsheet_key: "part-1" });
    const essay = { ...mcq("b"), type: "essay" } as ExerciseNode;
    const speaking = { ...mcq("c"), type: "speaking" } as ExerciseNode;
    const pages = pagesOf([mcq("a"), essay, speaking, mcq("d"), mcq("e")], {
      a: part,
      b: part,
      c: part,
      d: part,
      e: part,
    });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1], [2], [3, 4]]);
  });

  it("keeps a full reading test in a part on its own page", () => {
    const part = stub({ kind: "part", appsheet_key: "part-1" });
    const full = { ...mcq("b"), type: "reading-full-test" } as ExerciseNode;
    const pages = pagesOf([mcq("a"), full, mcq("c")], { a: part, b: part, c: part });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1], [2]]);
  });

  it("keeps a part's sections and its loose questions on separate pages", () => {
    const part = stub({ kind: "part", appsheet_key: "part-1" });
    const section = stub({ appsheet_key: "sec-1", parent: part });
    const pages = pagesOf([mcq("a"), mcq("b"), mcq("c"), mcq("d")], {
      a: part,
      b: section,
      c: section,
      d: part,
    });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1, 2], [3]]);
  });

  it("starts a new page when the section changes", () => {
    const one = stub({ appsheet_key: "sec-1" });
    const two = stub({ appsheet_key: "sec-2" });
    const pages = pagesOf([mcq("a"), mcq("b"), mcq("c")], { a: one, b: two, c: two });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1, 2]]);
  });

  it("splits a section that isn't contiguous", () => {
    // Not a supported state — `lib/reorder.ts` keeps a section contiguous — but
    // if one ever arrives interleaved, paging must not silently merge across the
    // intruder and reorder the paper.
    const section = stub();
    const pages = pagesOf([mcq("a"), mcq("b"), mcq("c")], {
      a: section,
      b: null,
      c: section,
    });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0], [1], [2]]);
  });

  it("returns no pages for no nodes", () => {
    expect(buildPages([], new Map())).toEqual([]);
  });
});

describe("buildPages — paired listening matching", () => {
  const part = stub({ kind: "part", appsheet_key: "part-4" });
  const matching = (key: string, parent: CollectionStub | null = part) =>
    stub({ appsheet_key: key, parent, info: { layout: "multiple-matching" } });
  const speaker = (id: string, prompt: string) => {
    const node = mcq(id);
    return { ...node, content: { ...(node.content as object), prompt } } as ExerciseNode;
  };
  const speakers = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => speaker(`${prefix}${i}`, `Speaker ${i + 1}`));
  const stubsFor = (nodes: ExerciseNode[], section: CollectionStub) =>
    Object.fromEntries(nodes.map((node) => [node.id, section]));

  it("puts two matching tasks over the same speakers on one page", () => {
    const one = speakers("a", 5);
    const two = speakers("b", 5);
    const [taskOne, taskTwo] = [matching("t1"), matching("t2")];
    const pages = pagesOf([...one, ...two], { ...stubsFor(one, taskOne), ...stubsFor(two, taskTwo) });
    expect(pages).toHaveLength(1);
    expect(pages[0].stub).toBe(taskOne);
    expect(pages[0].nodeIndices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(pages[0].tasks?.map((t) => [t.stub.appsheet_key, t.nodeIndices])).toEqual([
      ["t1", [0, 1, 2, 3, 4]],
      ["t2", [5, 6, 7, 8, 9]],
    ]);
    expect(pageLayout(pages[0], [...one, ...two]).kind).toBe("paired-matching");
  });

  it("keeps each task on its own page when pairing is off", () => {
    const one = speakers("a", 2);
    const two = speakers("b", 2);
    const pages = buildPages(
      [...one, ...two],
      new Map(Object.entries({ ...stubsFor(one, matching("t1")), ...stubsFor(two, matching("t2")) })),
      { pairMatching: false },
    );
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0, 1], [2, 3]]);
    expect(pageLayout(pages[0], [...one, ...two]).kind).toBe("multiple-matching");
  });

  it("does not pair matchings over different items", () => {
    const one = speakers("a", 2);
    const two = [speaker("b0", "Writer A"), speaker("b1", "Writer B")];
    const pages = pagesOf([...one, ...two], { ...stubsFor(one, matching("t1")), ...stubsFor(two, matching("t2")) });
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0, 1], [2, 3]]);
  });

  it("does not pair across parts", () => {
    const one = speakers("a", 2);
    const two = speakers("b", 2);
    const other = stub({ kind: "part", appsheet_key: "part-5" });
    const pages = pagesOf([...one, ...two], {
      ...stubsFor(one, matching("t1")),
      ...stubsFor(two, matching("t2", other)),
    });
    expect(pages).toHaveLength(2);
  });

  it("does not pair a matching with another layout", () => {
    const one = speakers("a", 2);
    const two = speakers("b", 2);
    const plain = stub({ appsheet_key: "t2", parent: part });
    const pages = pagesOf([...one, ...two], { ...stubsFor(one, matching("t1")), ...stubsFor(two, plain) });
    expect(pages).toHaveLength(2);
    expect(pages[0].tasks).toBeUndefined();
  });
});

describe("pageLayout", () => {
  it("draws a gap-filling section WITH a passage as one inline cloze", () => {
    const nodes = [gap("a"), gap("b")];
    const section = stub({ passage: ["She has {gap} finished, and he {gap} too."] });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).kind).toBe("cloze");
  });

  it("keeps a gap-filling section with NO passage as separate questions", () => {
    // A run of independent gap-fill sentences ("Complete each sentence with the
    // correct form") shares an instruction, not a text. Sent to ClozeSection it
    // would hit the no-passage fallback, which reconstructs each sentence from
    // its before/after inside ONE <div> — so ten sentences would print as a
    // single run-on paragraph. A cloze is a passage with holes; no passage, no cloze.
    const nodes = [gap("a"), gap("b")];
    const [page] = pagesOf(nodes, { a: stub(), b: stub() });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  it("keeps a short-answer section question by question, not as a paragraph", () => {
    // A SAQ has no hole in a printed text — it is a question that stands on its
    // own. Drawn as a cloze it would lose its card, and with no section passage
    // to anchor into (a SAQ run is judged against the PART's reading passage, so
    // its own is empty) the whole run would print as ONE paragraph of stems with
    // inputs between them.
    const nodes = [shortAnswer("a"), shortAnswer("b")];
    const [page] = pagesOf(nodes, { a: stub(), b: stub() });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  it("keeps a rewriting section question by question too", () => {
    // Same reason: a whole sentence to redo, not a blank in a passage.
    const nodes = [rewriting("a"), rewriting("b")];
    const [page] = pagesOf(nodes, { a: stub(), b: stub() });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  it("keeps a lone gap question as a plain question, not a cloze", () => {
    // A standalone gap has no section summary to weave the blanks into.
    const nodes = [gap("a")];
    const [page] = pagesOf(nodes, { a: null });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  it("draws a gapped-text section as the dropdown table", () => {
    const nodes = [mcq("a"), mcq("b")];
    const section = stub({ info: { layout: "gapped-text" } });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).kind).toBe("gapped-text");
  });

  it("draws a guided-cloze mcq section as a cloze, not MCQ cards", () => {
    // Each blank prints its own options, but they live inside one passage —
    // split into cards, none of them can be answered.
    const nodes = [mcq("a"), mcq("b")];
    const section = stub({ info: { layout: "guided-cloze" }, passage: ["A {gap} b {gap}."] });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).kind).toBe("cloze");
  });

  it("leaves an mcq section with no layout as plain questions", () => {
    const nodes = [mcq("a"), mcq("b")];
    const section = stub({ passage: ["A reading passage."] });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  it("merges a multi-select section into one question group", () => {
    // "Choose TWO" is two marks — two mcq questions sharing a stem — so it is a
    // layout over the existing type rather than a type of its own.
    const nodes = [mcq("a"), mcq("b")];
    const section = stub({ info: { layout: "multi-select" } });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).kind).toBe("multi-select");
  });

  it("draws a jumbled-paragraph section as its own drag layout", () => {
    const nodes = [mcq("a"), mcq("b"), mcq("c")];
    const section = stub({ info: { layout: "jumbled-paragraph" } });
    const [page] = pagesOf(nodes, { a: section, b: section, c: section });
    expect(pageLayout(page, nodes).kind).toBe("jumbled-paragraph");
  });

  it("keeps the shell narrow for jumbled paragraphs, even under a part passage", () => {
    // The pieces sit beside their pool with no passage card, and the part's
    // passage is not drawn beside them.
    const nodes = [mcq("a"), mcq("b")];
    const parent = stub({ kind: "part", appsheet_key: "p1", passage: ["Reading."] });
    const section = stub({ info: { layout: "jumbled-paragraph" }, passage: ["Opening."], parent });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).hasPassage).toBe(false);
  });

  it("goes wide for a gapped text, as for any shared passage", () => {
    // Its passage draws in the same titled card as a reading passage, so the
    // page is as wide as every other shared-passage page.
    const nodes = [mcq("a"), mcq("b")];
    const section = stub({ info: { layout: "gapped-text" }, passage: ["A {gap} passage {gap}."] });
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).hasPassage).toBe(true);
    const bare = stub({ info: { layout: "gapped-text" } });
    const [empty] = pagesOf(nodes, { a: bare, b: bare });
    expect(pageLayout(empty, nodes).hasPassage).toBe(false);
  });

  it("draws an error-correction section over a passage as the hunt", () => {
    // The teacher's review shows the whole paragraph with every mistake marked;
    // the student must get the same, not one card per sentence, or the two
    // screens disagree about what the exercise is.
    const nodes = [errorCorrection("a"), errorCorrection("b")];
    const section = stub({ passage: ["A passage with two mistakes."] });
    const [page] = pagesOf(nodes, { a: section, b: section });
    const layout = pageLayout(page, nodes);
    expect(layout.kind).toBe("error-hunt");
    // The hunt renders that passage itself, so the shell must not also put it
    // in a side column — that would print it twice.
    expect(layout.hasPassage).toBe(false);
  });

  it("keeps error-correction as plain cards with no passage to hunt in", () => {
    const nodes = [errorCorrection("a")];
    const [page] = pagesOf(nodes, { a: stub() });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  it("still shows a part reading passage beside a hunt", () => {
    const nodes = [errorCorrection("a")];
    const parent = stub({ kind: "part", appsheet_key: "p1", passage: ["Reading."] });
    const section = stub({ passage: ["Hunt in me."], parent });
    const [page] = pagesOf(nodes, { a: section });
    expect(pageLayout(page, nodes).hasPassage).toBe(true);
  });

  it("falls back to plain questions when a section mixes types", () => {
    const nodes = [mcq("a"), gap("b")];
    const section = stub();
    const [page] = pagesOf(nodes, { a: section, b: section });
    expect(pageLayout(page, nodes).kind).toBe("questions");
  });

  describe("hasPassage — whether the shell goes wide", () => {
    it("is true for a passage on the section", () => {
      const nodes = [mcq("a")];
      const [page] = pagesOf(nodes, { a: stub({ passage: ["Text."] }) });
      expect(pageLayout(page, nodes).hasPassage).toBe(true);
    });

    it("is true for a passage inherited from the part", () => {
      const nodes = [mcq("a")];
      const parent = stub({ kind: "part", appsheet_key: "p1", passage: ["Text."] });
      const [page] = pagesOf(nodes, { a: stub({ parent }) });
      expect(pageLayout(page, nodes).hasPassage).toBe(true);
    });

    it("is false for a cloze whose only passage IS the cloze", () => {
      // The section's own text becomes the cloze body, so there is nothing left
      // to show beside it — going wide would leave an empty column.
      const nodes = [gap("a"), gap("b")];
      const section = stub({ passage: ["The summary ____."] });
      const [page] = pagesOf(nodes, { a: section, b: section });
      const layout = pageLayout(page, nodes);
      expect(layout.kind).toBe("cloze");
      expect(layout.hasPassage).toBe(false);
    });

    it("is true for a cloze that also sits under a reading passage", () => {
      const nodes = [gap("a"), gap("b")];
      const parent = stub({ kind: "part", appsheet_key: "p1", passage: ["Reading."] });
      const section = stub({ passage: ["The summary ____."], parent });
      const [page] = pagesOf(nodes, { a: section, b: section });
      expect(pageLayout(page, nodes).hasPassage).toBe(true);
    });

    it("is false with no collection at all", () => {
      const nodes = [mcq("a")];
      const [page] = pagesOf(nodes, { a: null });
      expect(pageLayout(page, nodes).hasPassage).toBe(false);
    });
  });

  describe("a guided cloze with no layout", () => {
    // An import from before the layout existed, or one the API dropped it
    // from, would otherwise fall back to cards with empty prompts beside
    // identical blanks.
    it("draws as a cloze when the passage has one {gap} per question", () => {
      const nodes = [mcq("a"), mcq("b")];
      const section = stub({ passage: ["The delay was {gap} and {gap}."] });
      const [page] = pagesOf(nodes, { a: section, b: section });
      expect(pageLayout(page, nodes).kind).toBe("cloze");
    });

    it("stays questions when the gap count does not match", () => {
      const nodes = [mcq("a"), mcq("b")];
      const section = stub({ passage: ["Only {gap} here."] });
      const [page] = pagesOf(nodes, { a: section, b: section });
      expect(pageLayout(page, nodes).kind).toBe("questions");
    });

    it("never overrides a layout the section names", () => {
      // A gapped text carries {gap} tokens too.
      const nodes = [mcq("a"), mcq("b")];
      const section = stub({
        info: { layout: "gapped-text" },
        passage: ["One {gap} two {gap}."],
      });
      const [page] = pagesOf(nodes, { a: section, b: section });
      expect(pageLayout(page, nodes).kind).toBe("gapped-text");
    });
  });
});

describe("a part that holds its task itself", () => {
  const map = (stubs: Record<string, CollectionStub | null>) => new Map(Object.entries(stubs));

  it("pages its questions together, and a plain part's questions together", () => {
    const cloze = stub({ appsheet_key: "part-1", kind: "part", passage: ["A {gap} b {gap}."], info: { layout: "cloze" } });
    const loose = stub({ appsheet_key: "questions", kind: "part" });
    const nodes = [gap("q1"), gap("q2"), mcq("q3"), mcq("q4")];
    const pages = buildPages(nodes, map({ q1: cloze, q2: cloze, q3: loose, q4: loose }));
    expect(pages.map((p) => p.nodeIndices)).toEqual([[0, 1], [2, 3]]);
  });

  it("draws a cloze from the part's own passage, with no reading column beside it", () => {
    const part = stub({ appsheet_key: "part-1", kind: "part", passage: ["A {gap} b {gap}."], info: { layout: "cloze" } });
    const layout = pageLayout({ stub: part, nodeIndices: [0, 1] }, [gap("q1"), gap("q2")]);
    expect(layout).toEqual({ kind: "cloze", hasPassage: false });
  });

  it("draws a gapped text from the part's passage", () => {
    const part = stub({ appsheet_key: "part-4", kind: "part", passage: ["One.", "{gap}", "Two."], info: { layout: "gapped-text" } });
    expect(pageLayout({ stub: part, nodeIndices: [0] }, [mcq("q1")]).kind).toBe("gapped-text");
  });

  it("keeps a reading part's article beside its questions", () => {
    const part = stub({ appsheet_key: "part-3", kind: "part", passage: ["An article."] });
    expect(pageLayout({ stub: part, nodeIndices: [0, 1] }, [mcq("q1"), mcq("q2")])).toEqual({
      kind: "questions",
      hasPassage: true,
    });
  });
});
