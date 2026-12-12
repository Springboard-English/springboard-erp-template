// The `/exercise` entry: the exercise model, the paper shapes and the pure
// helpers the paper renderer is built on, shared by the apps that run papers
// (Leap, app.springboard.vn). Opt-in: nothing in the root entry imports it, so
// an app that never runs a paper never bundles it or needs `zod`.

export * from "./types";
export * from "./i18n";
export * from "./messages";

export * from "./lib/answer-files";
export * from "./lib/attempt-answer";
export * from "./lib/collection-info";
export * from "./lib/error-correction";
export * from "./lib/error-hunt";
export * from "./lib/exam-field";
export * from "./lib/exercise-pages";
export * from "./lib/exercises";
export * from "./lib/gap-token";
export * from "./lib/gap-move";
export * from "./lib/answer-key-bridge";
export * from "./lib/question-nav-groups";
export * from "./lib/matching-legend";
export * from "./lib/media-file";
export * from "./lib/media-window";
export * from "./lib/option-images";
export * from "./lib/option-letters";
export * from "./lib/passage";
export * from "./lib/passage-markup";
export * from "./lib/prompt-scale";
export * from "./lib/question-summary";
export * from "./lib/recorder";
export * from "./lib/recording-deck";
export * from "./lib/transcript";
export * from "./lib/section-type";
export * from "./lib/api-error";
export * from "./lib/grading";
export * from "./lib/keyboard";
export * from "./lib/media-playback";
export * from "./lib/tour-anchors";
export * from "./lib/use-dismiss-outside";
export * from "./lib/use-scroll-pane";

// The renderers. Their colours are the Leap theme's tokens, so an app using them carries that theme.
export * from "./components/annotatable-passage";
export * from "./components/answer-value";
export * from "./components/category-pill";
export * from "./components/clickable-sentence";
export * from "./components/cloze-section";
export * from "./components/collection-context";
export * from "./components/error-correction";
export * from "./components/error-hunt-section";
export * from "./components/essay-response";
export * from "./components/exercise-edit";
export * from "./components/topic-pool";
export * from "./components/exercise-page";
export * from "./components/exercise-renderer";
export * from "./components/explanation";
export * from "./components/frame";
export * from "./components/gapped-text-section";
export * from "./components/highlighter";
export * from "./components/inline-blank";
export * from "./components/jumbled-paragraphs";
export * from "./components/matching-buttons";
export * from "./components/mcq-choice-group";
export * from "./components/multi-select-section";
export * from "./components/option-image";
export * from "./components/transcript-panel";
export * from "./components/paragraph-drop";
export * from "./components/passage-text";
export * from "./components/recording-deck";
export * from "./components/root-pick";
export * from "./components/short-answer";
export * from "./components/speaking-response";
export * from "./components/split-view";
export * from "./components/true-false";

// The runner chrome around a paper.
export * from "./runner/answer-receipt";
export * from "./runner/exit-confirm-dialog";
export * from "./runner/notes-button";
export * from "./runner/pagination-bar";
export * from "./runner/question-nav";
export * from "./runner/review-checklist";
export * from "./runner/score-summary";
export * from "./runner/section-nav";
export * from "./runner/submit-confirm-dialog";

// The live runner: join a run by code, sit it full screen, see the result.
export * from "./live/answer-outbox";
export * from "./live/api";
export * from "./live/attempt-expired";
export * from "./live/attempt-result-view";
export * from "./live/attempt-review-paper";
export * from "./live/challenge-closed";
export * from "./live/config";
export * from "./live/detail-skeleton";
export * from "./live/device-support";
export * from "./live/due-date";
export * from "./live/exam-clock";
export * from "./live/exam-signature";
export * from "./live/exam-watermark";
export * from "./live/exam-watermark-overlay";
export * from "./live/exercise-runner";
export * from "./live/eye-care-note";
export * from "./live/feedback";
export * from "./live/feedback-rules";
export * from "./live/fullscreen-exempt";
export * from "./live/fullscreen-gate";
export * from "./live/grading";
export * from "./live/i18n";
export * from "./live/icons";
export * from "./live/join";
export * from "./live/live-channel";
export * from "./live/live-phase";
export * from "./live/live-student";
export * from "./live/paper-parts";
export * from "./live/pending-paper";
export * from "./live/privacy-screen";
export * from "./live/queries";
export * from "./live/question-list-dialog";
export * from "./live/released-key";
export * from "./live/resource-timing";
export * from "./live/results";
export * from "./live/retake-button";
export * from "./live/review-submit";
export * from "./live/roles";
export * from "./live/run-facts";
export * from "./live/runner-heading";
export * from "./live/skill-breakdown";
export * from "./live/skill-breakdown-panel";
export * from "./live/standing-panel";
export * from "./live/student-page-shell";
export * from "./live/student-shell";
export * from "./live/submission-confirmation";
export * from "./live/timed-part-gates";
export * from "./live/tour";
export * from "./live/use-answer-files";
export * from "./live/use-copy-guard";
export * from "./live/use-fullscreen";
export * from "./live/use-fullscreen-exempt";
export * from "./live/use-proctoring";
export * from "./live/use-session-timer";
export * from "./live/use-window-away";
export * from "./live/waiting-room";

// The AI import: read a paper with the AI, review what came back, save it as
// a test (or, in Leap, as library questions). The app sets its routes and save
// target with `configureImport` and mounts `AiExtract` on its own route.
export { AiExtract } from "./import/ai-extract";
// The editor the import reviews in, for an app's own question editors too, so
// every place a teacher edits questions is the same screen.
export {
  RunnerEditor,
  type RunnerChanges,
  type RunnerEditorProps,
  type RunnerQuestionOptions,
} from "./import/runner-editor";
export { CollectionSettingsFields, SectionSettingsBar, SectionTitleField } from "./import/collection-settings";
export type { SettingsCollection } from "./import/settings-collection";
export { configureImport, importOptions, type ImportMode, type ImportOptions, type TestSetFieldProps } from "./import/config";
