// One task, one part: when a part holds a single section, the import saves
// that section's task on the part itself (its passage, layout and questions)
// rather than as a section inside it. Pure, so the rule is tested apart from
// the save.

import type { ExtractedCollection } from "./api";

/** How a lone section folds into its part at save time. */
export interface LoneSectionFold {
  /** The section's ref, whose questions are saved on the part. */
  sectionRef: string;
  /** The part as saved, carrying the section's task. */
  part: ExtractedCollection;
}

/**
 * The parts to save with their one section folded in. A part folds when the
 * kept questions sit in exactly one of its sections and none directly on it,
 * unless both carry a text (an article beside a summary to complete keeps its
 * section) or the section is a speaking topic pool, whose prompts live on a
 * section.
 */
export function foldLoneSections(
  collections: ExtractedCollection[],
  keptRefs: ReadonlySet<string>,
  loosePartRefs: ReadonlySet<string>,
): LoneSectionFold[] {
  const folds: LoneSectionFold[] = [];
  for (const part of collections) {
    if (part.kind !== "part" || !keptRefs.has(part.ref) || loosePartRefs.has(part.ref)) continue;
    const sections = collections.filter((c) => c.kind === "section" && c.parent_ref === part.ref && keptRefs.has(c.ref));
    if (sections.length !== 1) continue;
    const [section] = sections;
    const partText = (part.passage ?? []).some((p) => p.trim());
    const sectionText = (section.passage ?? []).some((p) => p.trim());
    if ((partText && sectionText) || section.info?.layout === "topic-pool") continue;
    folds.push({
      sectionRef: section.ref,
      part: {
        ...part,
        // The part's rubric, then whatever the section adds to it.
        instruction: [part.instruction, section.instruction].filter((t) => t?.trim()).join("\n") || null,
        passage_title: sectionText ? section.passage_title || part.passage_title : part.passage_title,
        passage: sectionText ? section.passage : part.passage,
        info: section.info ?? part.info,
      },
    });
  }
  return folds;
}
