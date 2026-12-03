import type { ReactNode } from "react";

import { Input, Label } from "../../exports";
import { cn } from "../../lib/utils";
import type { SettingsCollection } from "./settings-collection";
import { useStableI18n } from "./i18n";
import { PartTimerFields } from "./part-timer-fields";
import { EMPTY_PART_TIMERS } from "./part-timers";
import { SectionLayoutField } from "./section-info-fields";

// The heading drop-down's fields for a page's section and part, shared by the
// AI import and an app's own question editors, so both edit a section the same
// way.

/**
 * What the runner's heading drop-down adds for the page's section and part,
 * beyond the titles and instructions it types in place: the section's task
 * and title, and the part's timers. Word banks and passages are edited
 * on the page itself.
 */
export function CollectionSettingsFields({
  part,
  section,
  onChange,
  sectionTypes,
  hunt,
  onHuntChange,
  partTimers = true,
}: {
  part: SettingsCollection | null;
  section: SettingsCollection | null;
  onChange: (ref: string, patch: Partial<SettingsCollection>) => void;
  sectionTypes: string[];
  hunt: boolean;
  /** Offered only where new questions can be pinned to error correction. */
  onHuntChange?: (ref: string, hunt: boolean) => void;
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
          <PartTimerFields
            value={part.timers ?? EMPTY_PART_TIMERS}
            onChange={(timers) => onChange(part.ref, { timers })}
            idPrefix={`heading-timer-${part.ref}`}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The page's section task as a small pill for the runner's top bar, beside
 * the heading: the task list opens from it. Anything the host adds (`extra`)
 * follows it.
 */
export function SectionSettingsBar({
  section,
  onChange,
  sectionTypes,
  hunt,
  onHuntChange,
  extra,
}: {
  section: SettingsCollection;
  onChange: (ref: string, patch: Partial<SettingsCollection>) => void;
  sectionTypes: string[];
  hunt: boolean;
  onHuntChange?: (ref: string, hunt: boolean) => void;
  extra?: ReactNode;
}) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <SectionLayoutField
        pill
        info={section.info}
        questionTypes={sectionTypes}
        hunt={hunt}
        onHuntChange={onHuntChange ? (next) => onHuntChange(section.ref, next) : undefined}
        onChange={(info) => onChange(section.ref, { info })}
      />
      {extra}
    </span>
  );
}

/** A section's optional title, for the heading drop-down (the top descriptor). */
export function SectionTitleField({
  section,
  onChange,
}: {
  section: SettingsCollection;
  onChange: (ref: string, patch: Partial<SettingsCollection>) => void;
}) {
  const { t } = useStableI18n();
  return (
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
  );
}
