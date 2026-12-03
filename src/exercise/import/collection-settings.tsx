import type { ReactNode } from "react";

import { Input, Label } from "../../exports";
import { cn } from "../../lib/utils";
import type { SettingsCollection } from "./settings-collection";
import { useStableI18n } from "./i18n";
import { MARKS_STEP, marksFromInput } from "./marks";
import { PartTimerFields } from "./part-timer-fields";
import { EMPTY_PART_TIMERS } from "./part-timers";
import { SectionLayoutField } from "./section-info-fields";

// The heading drop-down's fields for a page's section and part, shared by the
// AI import and an app's own question editors, so both edit a section the same
// way.

/**
 * What the runner's heading drop-down adds for the page's section and part,
 * beyond the titles and instructions it types in place: the section's task,
 * title and marks, and the part's timers. Word banks and passages are edited
 * on the page itself.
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
        </div>
      ) : null}
      {part && partTimers ? (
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
        </div>
      ) : null}
    </div>
  );
}

/** A section's marks for each of its questions; nothing without `onChange`. */
export function SectionMarksField({
  section,
  marks,
  onChange,
  compact = false,
}: {
  section: SettingsCollection;
  marks?: number | null;
  onChange?: (ref: string, points: number) => void;
  /** In a bar: without the line saying it applies to every question. */
  compact?: boolean;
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
      {compact ? null : (
        <span className="text-xs text-muted-foreground">
          {t("exercise.import.aiExtract.marksApply", "applies to every question in this run")}
        </span>
      )}
    </div>
  );
}


/**
 * The page's section settings as one slim bar above its questions in the
 * editor: task, marks each and section title in a row, then anything the host
 * adds (`extra`). The word bank is edited where the page shows it.
 */
export function SectionSettingsBar({
  section,
  onChange,
  sectionTypes,
  hunt,
  onHuntChange,
  marks,
  onMarksChange,
  extra,
}: {
  section: SettingsCollection;
  onChange: (ref: string, patch: Partial<SettingsCollection>) => void;
  sectionTypes: string[];
  hunt: boolean;
  onHuntChange?: (ref: string, hunt: boolean) => void;
  marks: number | null;
  onMarksChange?: (ref: string, points: number) => void;
  extra?: ReactNode;
}) {
  const { t } = useStableI18n();
  return (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-2 rounded-2xl border bg-card px-4 py-3 shadow-sm">
      <SectionLayoutField
        info={section.info}
        questionTypes={sectionTypes}
        hunt={hunt}
        onHuntChange={onHuntChange ? (next) => onHuntChange(section.ref, next) : undefined}
        onChange={(info) => onChange(section.ref, { info })}
      />
      <SectionMarksField section={section} marks={marks} onChange={onMarksChange} compact />
      <Input
        aria-label={t("exercise.import.aiExtract.sectionTitle", "Section title (optional)")}
        placeholder={t("exercise.import.aiExtract.sectionTitle", "Section title (optional)")}
        value={section.title ?? ""}
        className="h-9 w-56 text-sm"
        onChange={(e) => onChange(section.ref, { title: e.target.value || null })}
      />
      {extra ? <div className="ml-auto flex flex-wrap items-center gap-2">{extra}</div> : null}
    </div>
  );
}
