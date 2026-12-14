import { useState, type ReactNode } from "react";
import { CheckCircle2, CirclePlay, XCircle } from "lucide-react";
import {
  DataView,
  FilterPills,
  type SimpleDataTableColumn,
} from "../../exports";

import { AnswerValue, rawAnswer } from "../components/answer-value";
import { Explanation } from "../components/explanation";
import { useRecordingDeck } from "../components/recording-deck";
import { usePlayFrom } from "../components/transcript-panel";
import { cueClock, type AnswerEvidence } from "../lib/transcript";
import { ScoreSummary } from "../runner/score-summary";
import { formatAnswer } from "../lib/attempt-answer";
import { huntParagraph } from "../lib/error-hunt";
import { exerciseNodeSchema, type ExerciseNode } from "../lib/exercises";
import { questionLabel } from "../lib/question-summary";
import { SkillBreakdown } from "./skill-breakdown-panel";
import { StandingPanel, type StandingScope } from "./standing-panel";
import type {
  AnswerResultItem,
  ParticipantBoard,
  ParticipantResult,
} from "./api";
import type { CollectionStub } from "./api";
import { useStableI18n } from "./i18n";
import { gradedFromResult } from "./grading";
import { releasedAnswerKey } from "./released-key";
import { formatMarks } from "./results";
import {
  participantLayoutRows,
  participantSkillRows,
  participantTypeRows,
  type SkillBarRow,
} from "./skill-breakdown";
import { TOUR_ANCHORS, tourAnchorProps } from "./tour";

// A student's graded paper: a top section — the score beside its split by
// skill — and one table row per question with the verdict, their own answer,
// the teacher's explanation and any comment.
//
// ONE component for two screens. The runner draws this the moment the gated
// result comes back after Submit, and the review screen (`/student/attempts`)
// draws it again for any past run — the runner keeps its inline copy because a
// guest on a public link has no student home to be sent to. Two renderings of
// the same result that were written twice would drift, and the first thing to
// drift would be which row gets called "not answered".
//
// The top section is a CONTAINER query (`@3xl`), not a viewport one: the same
// component renders inside the runner's 48rem page shell and the dashboard's
// full-width content pane, and a viewport `lg:` would split the runner's narrow
// column into two unreadable slivers.
//
// The key appears only when the run released it (`answer_key_released`, once
// the run has ENDED — api `get_participant_result`), as its own column printed by
// `releasedAnswerKey`. The nodes stay the student-safe session exercises; the
// key rides the gated result item and is never handed to a renderer.
// `AnswerResultItem.answer` is their own submission, released on the same gate
// as the score.
export function AttemptResultView({
  nodes,
  result,
  studentName,
  footer,
  collectionByNode,
  boards,
  ownAttemptKeys,
}: {
  nodes: ExerciseNode[];
  result: ParticipantResult;
  studentName?: string;
  footer?: ReactNode;
  /** The run's and its results group's boards, when the page has read them. */
  boards?: { run?: ParticipantBoard | null; group?: ParticipantBoard | null };
  /** The viewer's own attempt keys, marked on a board. */
  ownAttemptKeys?: readonly string[];
  /** Each node's collection stub. An error hunt's pick is an offset into its
   * section's passage, so without this the word they marked can't be named. */
  collectionByNode?: Map<string, CollectionStub | null>;
}) {
  const { t } = useStableI18n();
  const graded = gradedFromResult(result);
  const itemByKey = new Map(
    (result.items ?? []).map((item) => [item.exercise_key, item]),
  );
  const rows: ResultRow[] = nodes.map((node, index) => ({
    index,
    node,
    item: itemByKey.get(node.id),
    huntText: huntParagraph(collectionByNode?.get(node.id)),
  }));
  const skillRows = participantSkillRows(result.by_skill, t);
  const typeRows = participantTypeRows(result.by_type, t);
  // Tasks are only worth a view when some section names one beyond its type.
  const layoutRows = (result.by_layout ?? []).some((row) => row.layout)
    ? participantLayoutRows(result.by_layout, t)
    : [];

  return (
    <div className="@container space-y-6">
      <section
        {...tourAnchorProps(TOUR_ANCHORS.runnerScore)}
        className={
          skillRows.length > 0
            ? "grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"
            : undefined
        }
      >
        <ScoreSummary result={graded} studentName={studentName} />
        <BreakdownPanel skillRows={skillRows} typeRows={typeRows} layoutRows={layoutRows} />
      </section>
      <StandingPanel
        standing={result.standing}
        bySkill={result.standing_by_skill}
        title={t("exercise.live.standing.titleStudent", "Where you sit in the class")}
        subject={t("exercise.live.standing.you", "You")}
        scopes={standingScopes(result, t, boards)}
        board={boards?.run}
        ownKeys={ownAttemptKeys}
      />
      <ResultTable rows={rows} showKey={result.answer_key_released === true} />
      {footer}
    </div>
  );
}

/** Fewest counted attempts a results group's place is shown among, so no
 * classmate's score can be worked out from it. */
export const GROUP_STANDING_MIN_COHORT = 5;

/**
 * The rooms the standing panel switches between: the run, then its results
 * group when the API places the student there among enough attempts.
 */
function standingScopes(
  result: ParticipantResult,
  t: ReturnType<typeof useStableI18n>["t"],
  boards?: { run?: ParticipantBoard | null; group?: ParticipantBoard | null },
): StandingScope[] {
  const group = result.results_group_standing;
  if (!group || group.cohort_size < GROUP_STANDING_MIN_COHORT) return [];
  return [
    {
      key: "run",
      label: t("exercise.live.standing.thisRun", "This run"),
      standing: result.standing,
      bySkill: result.standing_by_skill,
      board: boards?.run,
    },
    {
      key: "group",
      label: result.results_group_name || t("exercise.live.standing.group", "Results group"),
      title: t("exercise.live.standing.titleGroup", "Where you sit across every sitting"),
      standing: group,
      bySkill: (result.results_group_standing_by_skill ?? []).filter(
        (row) => row.cohort_size >= GROUP_STANDING_MIN_COHORT,
      ),
      averageLabel: t("exercise.live.standing.groupAverage", "Group average"),
      medianLabel: t("exercise.live.standing.groupMedian", "Group median"),
      cohortLabel: t("exercise.live.standing.groupCohort", "Group"),
      board: boards?.group,
    },
  ];
}

type BreakdownView = "skill" | "type" | "layout";

/**
 * The score split three ways, one at a time: by skill, by question type within
 * a skill, and by section task. A view with no rows (an older API, or a paper
 * with no section task) is not offered.
 */
function BreakdownPanel({
  skillRows,
  typeRows,
  layoutRows,
}: {
  skillRows: SkillBarRow[];
  typeRows: SkillBarRow[];
  layoutRows: SkillBarRow[];
}) {
  const { t } = useStableI18n();
  const [view, setView] = useState<BreakdownView>("skill");
  if (skillRows.length === 0) return null;
  const views: Array<{ value: BreakdownView; label: string; rows: SkillBarRow[] }> = [
    { value: "skill", label: t("exercise.live.attemptResult.bySkill", "By skill"), rows: skillRows },
    ...(typeRows.length > 0
      ? [{ value: "type" as const, label: t("exercise.live.attemptResult.byType", "By question type"), rows: typeRows }]
      : []),
    ...(layoutRows.length > 0
      ? [{ value: "layout" as const, label: t("exercise.live.attemptResult.byLayout", "By task"), rows: layoutRows }]
      : []),
  ];
  const current = views.find((option) => option.value === view) ?? views[0];
  return (
    // `min-w-0`: a grid item takes its content's width, and the pill row, which scrolls, must not set it.
    <div className="min-w-0 space-y-4 rounded-3xl border bg-card p-6 shadow-sm">
      {views.length > 1 ? (
        <FilterPills
          value={current.value}
          options={views.map(({ value, label }) => ({ value, label }))}
          onValueChange={setView}
          label={t("exercise.live.attemptResult.breakdown", "Breakdown")}
        />
      ) : (
        <h2 className="text-sm font-bold text-foreground">{current.label}</h2>
      )}
      <SkillBreakdown rows={current.rows} />
    </div>
  );
}

type ResultRow = {
  index: number;
  node: ExerciseNode;
  item: AnswerResultItem | undefined;
  huntText: string | null;
};

/**
 * Whether this row was answered at all.
 *
 * `answered` is on the item where the API lists every linked question. On an
 * older API an unreached question simply has no item, so a missing item means
 * the same thing — and must not fall through to the "marked" branch, or a
 * question the student never reached would print "Marked · 0".
 */
function wasAnswered(item: AnswerResultItem | undefined): boolean {
  if (!item) return false;
  return item.answered !== false;
}

function Verdict({ item }: { item: AnswerResultItem | undefined }) {
  const { t } = useStableI18n();
  if (!wasAnswered(item)) {
    return <span className="font-semibold text-muted-foreground">{t("exercise.live.attemptResult.notAnswered", "Not answered")}</span>;
  }
  if (item?.correct === true) {
    return (
      <span className="flex items-center gap-1 font-semibold text-mint-700">
        <CheckCircle2 className="size-4" />
        {t("exercise.live.attemptResult.correct", "Correct")}
      </span>
    );
  }
  if (item?.correct === false) {
    return (
      <span className="flex items-center gap-1 font-semibold text-error">
        <XCircle className="size-4" />
        {t("exercise.live.attemptResult.incorrect", "Incorrect")}
      </span>
    );
  }
  // `correct` alone cannot tell a marked essay from an unmarked one — it stays
  // null through both — so this reads `pending` instead.
  if (item?.pending) {
    return <span className="font-semibold text-muted-foreground">{t("exercise.live.attemptResult.withTeacher", "With your teacher")}</span>;
  }
  // Marked by hand: a real score, and not a right/wrong one.
  return <span className="font-semibold text-mint-700">{t("exercise.live.attemptResult.marked", "Marked")}</span>;
}

/** The student's own answer in words, or null when there is none to show. */
function givenAnswer(row: ResultRow) {
  const answer = row.item?.answer;
  // Only when the API sent one: the field is absent from an older API, and an
  // absent answer must not print as "—" beside a tick.
  if (!wasAnswered(row.item) || answer === undefined || answer === null) return null;
  // Parsed rather than trusted, the same way the teacher's screen does it: the
  // runner builds its nodes with a cast, and a question whose content doesn't
  // fit its type must fall back to the raw value rather than be formatted down
  // a branch that doesn't apply to it.
  const parsed = exerciseNodeSchema.safeParse(row.node);
  return parsed.success
    ? formatAnswer(parsed.data, answer, row.huntText)
    : rawAnswer(answer);
}

/** The correct answer in words — not on a row they already got right, where it
 * would only repeat their own answer. */
function correctAnswer(row: ResultRow) {
  if (row.item?.correct === true) return null;
  const formatted = releasedAnswerKey(row.node, row.item?.answer_key);
  return formatted.kind === "none" ? null : formatted;
}

/** A question's points as "got/out of", or what there is of that. */
function pointsLine(item: AnswerResultItem | undefined): string {
  // `max_points` is absent on an older API; without it there is nothing
  // honest to print the points out of.
  if (item?.max_points !== undefined && item?.max_points !== null) {
    return `${formatMarks(item.points)}/${formatMarks(item.max_points)}`;
  }
  return item?.points !== undefined && item?.points !== null ? formatMarks(item.points) : "—";
}

/**
 * The marks for some questions of a graded paper, one card each: verdict and
 * points, their answer, the released key and the explanation. The review
 * paper draws it under each page; the rows are the results table's, so the
 * two screens name every answer in the same words.
 */
export function QuestionMarks({
  nodes,
  numbers,
  result,
  collectionByNode,
  evidence,
}: {
  nodes: ExerciseNode[];
  /** Each node's 1-based number on the paper. */
  numbers: number[];
  result: ParticipantResult;
  collectionByNode?: Map<string, CollectionStub | null>;
  /** Where each question's answer is said, by question key (`answerEvidence`). */
  evidence?: ReadonlyMap<string, AnswerEvidence[]>;
}) {
  const { t } = useStableI18n();
  const showKey = result.answer_key_released === true;
  const itemByKey = new Map((result.items ?? []).map((item) => [item.exercise_key, item]));
  return (
    <div className="space-y-3">
      {nodes.map((node, k) => {
        const row: ResultRow = {
          index: numbers[k] - 1,
          node,
          item: itemByKey.get(node.id),
          huntText: huntParagraph(collectionByNode?.get(node.id)),
        };
        const given = givenAnswer(row);
        const key = showKey ? correctAnswer(row) : null;
        return (
          <section key={node.id} className="rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-extrabold text-foreground">
                {t("exercise.renderer.questionNo", "Question {n}", { n: numbers[k] })}
              </span>
              <span className="flex items-center gap-3">
                <Verdict item={row.item} />
                <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                  {pointsLine(row.item)}
                </span>
              </span>
            </div>
            <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="mb-1 font-bold text-muted-foreground">
                  {t("exercise.live.attemptResult.yourAnswer", "Your Answer")}
                </dt>
                <dd>{given ? <AnswerValue formatted={given} /> : <span className="font-semibold text-muted-foreground">—</span>}</dd>
              </div>
              {key ? (
                <div className="min-w-0">
                  <dt className="mb-1 font-bold text-muted-foreground">
                    {t("exercise.live.attemptResult.correctAnswer", "Correct Answer")}
                  </dt>
                  <dd><AnswerValue formatted={key} /></dd>
                </div>
              ) : null}
            </dl>
            <Explanation text={row.item?.explanation ?? undefined} mode="result" className="mt-3">
              {evidence?.get(node.id)?.length ? <WhereItsSaid evidence={evidence.get(node.id) ?? []} /> : null}
            </Explanation>
            {row.item?.feedback ? (
              <p className="mt-3 rounded-xl bg-lav-bg p-3 text-sm font-semibold text-lav-700">{row.item.feedback}</p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/**
 * The teacher's explanation and comment under a question, across the whole row:
 * in the Question column a paragraph of explanation runs a few words a line.
 * Null when the question has neither.
 */
function RowNotes({ row }: { row: ResultRow }) {
  const explanation = row.item?.explanation ?? undefined;
  const feedback = row.item?.feedback;
  if (!explanation && !feedback) return null;
  return (
    <div className="space-y-2">
      {/* The explanation is the whole point of releasing results; a score alone teaches nothing. */}
      <Explanation text={explanation} mode="result" className="mt-0" />
      {/* Their comment, released on the same gate; the only place a student reads it. */}
      {feedback ? (
        <p className="rounded-xl bg-lav-bg p-3 text-sm font-semibold text-lav-700">{feedback}</p>
      ) : null}
    </div>
  );
}

/**
 * Inside the question's explanation: where in a recording its answer is
 * heard, each the time and the line said then (or the recording's title when
 * the transcript has no timed line there); pressed, it plays from there.
 */
function WhereItsSaid({ evidence }: { evidence: AnswerEvidence[] }) {
  const { t } = useStableI18n();
  const deck = useRecordingDeck();
  const playFrom = usePlayFrom(deck);
  return (
    <>
      {evidence.map((item, index) => (
        <div key={index}>
          <button
            type="button"
            disabled={!deck}
            onClick={() => playFrom(item.recordingId, item.startS)}
            aria-label={t("exercise.review.playFrom", "Play from {time}", { time: cueClock(item.startS) })}
            className="flex w-full items-baseline gap-2 text-left hover:underline"
          >
            <CirclePlay className="size-4 shrink-0 self-center" />
            <span className="font-mono text-xs tabular-nums">{cueClock(item.startS)}</span>
            <span className="min-w-0 flex-1 font-medium italic">
              {item.quote ? `“${item.quote}”` : item.recordingTitle}
            </span>
          </button>
        </div>
      ))}
    </>
  );
}

function ResultTable({ rows, showKey }: { rows: ResultRow[]; showKey: boolean }) {
  const { t } = useStableI18n();
  const [page, setPage] = useState(0);
  // The whole paper on one page by default: a student reads their result top
  // to bottom, and a pager in the middle of it is a pager they never asked for.
  const [pageSize, setPageSize] = useState(50);

  const columns: Array<SimpleDataTableColumn<ResultRow>> = [
    {
      id: "order",
      header: "#",
      className: "text-left w-12",
      cellClassName: "text-left align-top font-mono text-xs font-bold tabular-nums text-muted-foreground",
      render: (row) => String(row.index + 1),
    },
    {
      id: "question",
      header: t("exercise.live.attemptResult.question", "Question"),
      className: "text-left",
      cellClassName: "text-left align-top",
      render: (row) => (
        <p className="font-bold text-foreground">
          {questionLabel(
            row.node.type,
            row.node.content as Record<string, unknown>,
            t,
            row.node.title,
          )}
        </p>
      ),
    },
    {
      id: "answer",
      header: t("exercise.live.attemptResult.yourAnswer", "Your Answer"),
      className: "text-left",
      cellClassName: "text-left align-top text-xs",
      render: (row) => {
        const given = givenAnswer(row);
        return given ? (
          <AnswerValue formatted={given} />
        ) : (
          <span className="font-semibold text-muted-foreground">—</span>
        );
      },
    },
    ...(showKey
      ? [
          {
            id: "key",
            header: t("exercise.live.attemptResult.correctAnswer", "Correct Answer"),
            className: "text-left",
            cellClassName: "text-left align-top text-xs",
            render: (row: ResultRow) => {
              const key = correctAnswer(row);
              return key ? (
                <AnswerValue formatted={key} />
              ) : (
                <span className="font-semibold text-muted-foreground">—</span>
              );
            },
          },
        ]
      : []),
    {
      id: "verdict",
      header: t("exercise.live.attemptResult.result", "Result"),
      className: "text-left w-36",
      cellClassName: "text-left align-top text-sm",
      render: (row) => <Verdict item={row.item} />,
    },
    {
      id: "points",
      header: t("exercise.live.attemptResult.points", "Points"),
      className: "text-right w-24",
      cellClassName: "text-right align-top text-xs font-semibold tabular-nums text-muted-foreground",
      render: (row) => pointsLine(row.item),
    },
  ];

  return (
    <DataView
      phone="table"
      columns={columns}
      rows={rows}
      rowKey={(row) => row.node.id}
      rowDetail={(row) =>
        row.item?.explanation || row.item?.feedback ? <RowNotes row={row} /> : null
      }
      page={page}
      pageSize={pageSize}
      pageSizeOptions={[25, 50, 100]}
      onPageChange={setPage}
      onPageSizeChange={(next) => {
        setPageSize(next);
        setPage(0);
      }}
      emptyMessage={t("exercise.live.attemptResult.empty", "This paper has no questions.")}
      classNames={{
        root: "rounded-[20px] border-border shadow-sm",
        headCell: "bg-mint-bg text-mint-700",
        row: "hover:bg-mint-bg/30",
      }}
    />
  );
}
