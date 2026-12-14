import { useState } from "react";
import { DetailTabs, ScoreDistributionChart } from "../../exports";
import { SKILL_LABELS, type SkillTag } from "../lib/exercises";

import type { ParticipantBoard, ScoreStanding } from "./api";
import { valueLabel } from "./i18n";
import { useStableI18n } from "./i18n";
import { SKILL_ACCENTS } from "./icons";
import { formatMarks, formatPercentile, formatScore } from "./results";
import { cn } from "../../lib/utils";

// Where one attempt sits in its run: rank, percentile and the room's
// histogram with this student's bar picked out, for the whole paper or, on a
// tab, one skill.
//
// Every figure is the API's (`standing`, `standing_by_skill`), over the same
// counted attempts as the teacher's results screen, so a student's rank here
// and their row there cannot disagree. Draws nothing when the API sends no
// standing: an attempt that is not the counted one, or an older API.

type StandingView = "all" | SkillTag;

/**
 * One room a student can be placed in: the run, or the results group the run
 * is read in. The labels name the room on the switch and beside its figures.
 */
export interface StandingScope {
  key: string;
  label: string;
  /** The panel's heading while this room is shown; the panel's own title if absent. */
  title?: string;
  standing: ScoreStanding | null | undefined;
  bySkill: ScoreStanding[] | undefined;
  averageLabel?: string;
  medianLabel?: string;
  cohortLabel?: string;
  /** This room's board, when the student may read one. */
  board?: ParticipantBoard | null;
}

/**
 * The standing card on a student's result and on the teacher's view of one
 * attempt. `subject` names whose bar is highlighted ("You", "This student").
 */
export function StandingPanel({
  standing: runStanding,
  bySkill: runBySkill,
  title,
  subject,
  scopes,
  board: runBoard,
  ownKeys,
  className,
}: {
  standing: ScoreStanding | null | undefined;
  bySkill: ScoreStanding[] | undefined;
  title: string;
  subject: string;
  /** The run's board, listed under the chart; a scope carries its own. */
  board?: ParticipantBoard | null;
  /** The viewer's own attempt keys, whose board row is marked `subject`. */
  ownKeys?: readonly string[];
  /** More rooms than the run, switched in the header; the run is the first. */
  scopes?: StandingScope[];
  className?: string;
}) {
  const { t } = useStableI18n();
  const [view, setView] = useState<StandingView>("all");
  const [scopeKey, setScopeKey] = useState<string | null>(null);
  const offered = (scopes ?? []).filter((scope) => scope.standing);
  const scope = offered.find((row) => row.key === scopeKey) ?? offered[0];
  const standing = scope ? scope.standing : runStanding;
  const bySkill = scope ? scope.bySkill : runBySkill;
  const board = scope ? scope.board : runBoard;
  if (!standing) return null;
  const skills = (bySkill ?? []).filter((row) => row.skill);
  // One figure row and one chart at a time, switched like the results
  // screen's Score distribution, rather than a card per skill down the page.
  const skill = skills.find((row) => row.skill === view);
  const shown = skill ?? standing;
  const accent = skill?.skill ? SKILL_ACCENTS[skill.skill] : "rose";

  return (
    <section className={cn("rounded-3xl border bg-card p-6 shadow-sm", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-foreground">{scope?.title ?? title}</h2>
        {offered.length > 1 ? (
          <div
            role="group"
            aria-label={t("exercise.live.standing.scope", "Compare with")}
            className="inline-flex flex-wrap rounded-full border bg-muted/40 p-1"
          >
            {offered.map((row) => {
              const active = row.key === scope?.key;
              return (
                <button
                  key={row.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScopeKey(row.key)}
                  className={cn(
                    "min-h-9 rounded-full px-3 text-xs font-bold transition-colors",
                    active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {row.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      {skills.length > 0 ? (
        <DetailTabs<StandingView>
          className="mb-4"
          tabs={[
            { value: "all", label: t("exercise.live.scoreDist.allSkills", "All skills") },
            ...skills.map((row) => ({
              value: row.skill as StandingView,
              label: valueLabel(t, SKILL_LABELS[row.skill as SkillTag] ?? row.skill),
            })),
          ]}
          activeTab={skill ? view : "all"}
          onChange={setView}
          classNames={{ pill: "bg-primary" }}
        />
      ) : null}
      <StandingFigures standing={shown} averageLabel={scope?.averageLabel} medianLabel={scope?.medianLabel} />
      <ScoreDistributionChart
        className="mt-4"
        bins={shown.buckets}
        color={`var(--${accent}-300)`}
        highlightColor={`var(--${accent}-${skill ? 700 : 600})`}
        highlightScore={Number(shown.points)}
        height={180}
        ariaLabel={t("exercise.live.standing.aria", "Where this score sits among the class")}
        labels={{
          students: t("exercise.live.scoreDist.students", "Students"),
          percentile: t("exercise.live.scoreDist.percentile", "Percentile"),
          cohort: scope?.cohortLabel ?? t("exercise.live.standing.cohort", "Class"),
          highlight: subject,
        }}
      />
      {board && board.participants.length > 0 ? (
        <StandingBoard board={board} ownKeys={ownKeys ?? []} subject={subject} />
      ) : null}
    </section>
  );
}

/**
 * Everyone's counted attempt in the room, best first, under short names: the
 * practice app's board. Ties share a place; the viewer's own row is marked.
 */
function StandingBoard({
  board,
  ownKeys,
  subject,
}: {
  board: ParticipantBoard;
  ownKeys: readonly string[];
  subject: string;
}) {
  const { t } = useStableI18n();
  const places = boardPlaces(board.participants.map((row) => Number(row.points)));
  return (
    <div className="mt-6">
      <h3 className="mb-2 text-xs font-bold text-muted-foreground">
        {t("exercise.live.standing.board", "Everyone who sat it")}
      </h3>
      <ol className="divide-y">
        {board.participants.map((row, index) => {
          const own = ownKeys.includes(row.participant_key);
          return (
            <li
              key={row.participant_key}
              className={cn("flex items-center gap-3 py-2 text-sm", own && "font-bold text-foreground")}
            >
              <span className="w-8 shrink-0 text-right font-bold tabular-nums text-muted-foreground">
                #{places[index]}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {row.display_name || "–"}
                {own ? <span className="ml-2 text-xs text-primary">{subject}</span> : null}
              </span>
              <span className="shrink-0 tabular-nums">
                {formatMarks(row.points)}/{formatMarks(board.max_points)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Each score's place in a best-first list, ties sharing the higher place. */
export function boardPlaces(points: readonly number[]): number[] {
  return points.map((value) => 1 + points.filter((other) => other > value).length);
}

/**
 * Rank, percentile and the score beside the room's average and median, as a
 * row of small figures.
 */
function StandingFigures({
  standing,
  averageLabel,
  medianLabel,
}: {
  standing: ScoreStanding;
  averageLabel?: string;
  medianLabel?: string;
}) {
  const { t } = useStableI18n();
  const figures = [
    {
      label: t("exercise.live.standing.rank", "Rank"),
      value: t("exercise.live.standing.rankOf", "{rank} of {total}", {
        rank: standing.rank,
        total: standing.cohort_size,
      }),
    },
    {
      label: t("exercise.live.scoreDist.percentile", "Percentile"),
      value: formatPercentile(standing.percentile),
    },
    {
      label: t("exercise.live.standing.score", "Score"),
      value: `${formatMarks(standing.points)}/${formatMarks(standing.max_points)}`,
    },
    {
      label: averageLabel ?? t("exercise.live.standing.average", "Class average"),
      value: formatScore(standing.average_points),
    },
    {
      label: medianLabel ?? t("exercise.live.standing.median", "Class median"),
      value: formatScore(standing.median_points),
    },
  ];
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2">
      {figures.map((figure) => (
        <div key={figure.label}>
          <dt className="text-[11px] font-semibold text-muted-foreground">{figure.label}</dt>
          <dd className="text-lg font-extrabold text-foreground">
            {figure.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
