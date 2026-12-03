import { useState } from "react";
import { Plus } from "lucide-react";

import { Button, Input, Label } from "../../exports";
import { cn } from "../../lib/utils";
import { ERROR_HUNT, joinPassage, sectionTask, splitPassage, usesBlanks } from "../index";
import type { SettingsCollection } from "./settings-collection";
import { useStableI18n } from "./i18n";
import { MARKS_STEP, marksFromInput } from "./marks";
import { PartTimerFields } from "./part-timer-fields";
import { EMPTY_PART_TIMERS } from "./part-timers";
import { PassageEditor } from "./passage-editor";
import { SectionLayoutField, SectionWordBankField } from "./section-info-fields";

// The heading drop-down's fields for a page's section and part, shared by the
// AI import and an app's own question editors, so both edit a section the same
// way.

/**
 * What the runner's heading drop-down adds for the page's section and part,
 * beyond the titles and instructions it types in place: the section's task,
 * title, marks and word bank, each one's passage title, a passage where none
 * was found, and the part's timers. Everything the old settings pane held,
 * where the teacher already looks.
 */
export function CollectionSettingsFields({
  part,
  section,
  onChange,
  sectionTypes,
  hunt,
  onHuntChange,
  marks,
  onMarksChange,
  partTimers = true,
}: {
  part: SettingsCollection | null;
  section: SettingsCollection | null;
  onChange: (ref: string, patch: Partial<SettingsCollection>) => void;
  sectionTypes: string[];
  hunt: boolean;
  /** Offered only where new questions can be pinned to error correction. */
  onHuntChange?: (ref: string, hunt: boolean) => void;
  marks: number | null;
  onMarksChange?: (ref: string, points: number) => void;
  /** False where the screen sets a part's timers elsewhere (a saved test). */
  partTimers?: boolean;
}) {
  const { t } = useStableI18n();
  // The group heading is the design system's caption (700 / 12); each field has a Label, as on the save page.
  const label = "text-xs font-bold text-muted-foreground";
  return (
    <div className="space-y-4">
      {section ? (
        <div className="space-y-2.5">
          <p className={label}>{t("exercise.import.aiExtract.section", "Section")}</p>
          <SectionLayoutField
            info={section.info}
            questionTypes={sectionTypes}
            hunt={hunt}
            onHuntChange={onHuntChange ? (next) => onHuntChange(section.ref, next) : undefined}
            onChange={(info) => onChange(section.ref, { info })}
          />
          <SectionMarksField section={section} marks={marks} onChange={onMarksChange} />
          <div className="grid gap-1.5">
            <Label htmlFor={`heading-section-title-${section.ref}`}>
              {t("exercise.import.aiExtract.sectionTitle", "Section title (optional)")}
            </Label>
            <Input
              id={`heading-section-title-${section.ref}`}
              value={section.title ?? ""}
              onChange={(e) => onChange(section.ref, { title: e.target.value || null })}
            />
          </div>
          <PassageAdder
            collection={section}
            onChange={onChange}
            titlePlaceholder={t("exercise.import.aiExtract.sectionPassageTitle", "Section passage title")}
            passagePlaceholder={
              hunt || sectionTask(section.info?.layout, sectionTypes) === ERROR_HUNT
                ? t("exercise.import.aiExtract.sectionPassageHunt", "Section passage, with its mistakes still in it")
                : t("exercise.import.aiExtract.sectionPassage", "Section passage")
            }
            blanks={usesBlanks(section.info?.layout)}
            markup={!hunt && sectionTask(section.info?.layout, sectionTypes) !== ERROR_HUNT}
          />
          {/* Offered on any gap-family section, so a box the extractor missed can be added. */}
          <SectionWordBankField
            info={section.info}
            show={sectionTypes.some((type) => type === "gap-filling" || type === "rewriting")}
            onChange={(info) => onChange(section.ref, { info })}
          />
        </div>
      ) : null}
      {part ? (
        <div className={cn("space-y-2.5", section && "border-t pt-3")}>
          <p className={label}>{t("exercise.import.aiExtract.part", "Part")}</p>
          {/* Set on the test when the import adds the part to one. */}
          {partTimers ? (
            <PartTimerFields
              value={part.timers ?? EMPTY_PART_TIMERS}
              onChange={(timers) => onChange(part.ref, { timers })}
              idPrefix={`heading-timer-${part.ref}`}
            />
          ) : null}
          <PassageAdder
            collection={part}
            onChange={onChange}
            titlePlaceholder={t("exercise.import.aiExtract.partPassageTitle", "Part passage title")}
            passagePlaceholder={t("exercise.import.aiExtract.partPassage", "Part passage")}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * A part's or section's passage title, and its passage when none was found:
 * an "Add passage" button that opens the editor. A passage the page already
 * shows is edited there, with Edit passage.
 */
function PassageAdder({
  collection,
  onChange,
  titlePlaceholder,
  passagePlaceholder,
  blanks,
  markup,
}: {
  collection: SettingsCollection;
  onChange: (ref: string, patch: Partial<SettingsCollection>) => void;
  titlePlaceholder: string;
  passagePlaceholder: string;
  blanks?: boolean;
  markup?: boolean;
}) {
  const { t } = useStableI18n();
  const hasPassage = Boolean(collection.passage?.some((p) => p.trim()));
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-2">
      <div className="grid gap-1.5">
        <Label htmlFor={`heading-passage-title-${collection.ref}`}>{titlePlaceholder}</Label>
        <Input
          id={`heading-passage-title-${collection.ref}`}
          value={collection.passage_title ?? ""}
          onChange={(e) => onChange(collection.ref, { passage_title: e.target.value || null })}
        />
      </div>
      {hasPassage && !adding ? null : adding ? (
        <PassageEditor
          value={joinPassage(collection.passage)}
          rows={5}
          placeholder={passagePlaceholder}
          blanks={blanks}
          markup={markup}
          onChange={(text) => onChange(collection.ref, { passage: splitPassage(text) })}
        />
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          {t("exercise.import.aiExtract.addPassage", "Add passage")}
        </Button>
      )}
    </div>
  );
}

/** A section's marks for each of its questions; nothing without `onChange`. */
export function SectionMarksField({
  section,
  marks,
  onChange,
}: {
  section: SettingsCollection;
  marks?: number | null;
  onChange?: (ref: string, points: number) => void;
}) {
  const { t } = useStableI18n();
  if (!onChange) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <label
        htmlFor={`section-marks-${section.ref}`}
        className="text-sm font-medium text-foreground"
      >
        {t("exercise.import.aiExtract.marksEach", "Marks each")}
      </label>
      <Input
        id={`section-marks-${section.ref}`}
        type="number"
        min={0}
        step={MARKS_STEP}
        // Empty (not 0) when the run's questions disagree — 0 is a real mark
        // here, so it cannot double as "no shared value".
        value={marks ?? ""}
        placeholder={t("exercise.import.aiExtract.marksMixed", "Mixed")}
        className="w-20"
        onChange={(e) => {
          const next = Number(e.target.value);
          if (e.target.value === "" || !Number.isFinite(next) || next < 0) return;
          onChange(section.ref, marksFromInput(e.target.value));
        }}
      />
      <span className="text-xs text-muted-foreground">
        {t("exercise.import.aiExtract.marksApply", "applies to every question in this run")}
      </span>
    </div>
  );
}

