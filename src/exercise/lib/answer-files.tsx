import { createContext, useContext, type ReactNode } from "react";

import type { RecordingWindow } from "./recorder";

/** One student's file for one question, as the app's API reports it. */
export interface AnswerFile {
  /** `pending` until the file exists in Drive and is shared to the student. */
  status: "pending" | "ready" | "failed";
  /** The bare Drive id; null while pending. */
  driveFileId: string | null;
  /** When the file was handed in and locked; null while it can be written. */
  handedInAt: string | null;
  /** Why the file failed, when it did. */
  lastError?: string | null;
}

/** Hands a finished recording in; resolves to the stored answer's file key. */
export type FinishRecording = (recording: Blob) => Promise<string>;

/**
 * How a runner answers essays and speaking questions in files rather than inline.
 * Absent (the default), an essay is typed in place and a speaking question has
 * no recorder.
 */
export interface AnswerFiles {
  /** The student's own file for this question, when it is answered in one. */
  file: (nodeId: string) => AnswerFile | undefined;
  /**
   * Start a recording for a speaking question: asks the API for somewhere to
   * put it, so it rejects (with the server's reason) once the attempt is shut.
   * The returned function uploads and hands in the take.
   */
  beginRecording?: (nodeId: string, contentType: string) => Promise<FinishRecording>;
  /** False once time is up: no new recording starts, one under way still hands in. */
  canStartRecording?: boolean;
  /**
   * A speaking question's part clock, when its part is timed: the recorder
   * counts down preparation, records by itself when it ends (for the question
   * the runner marks), and hands in at the deadline. Absent: press to record,
   * capped by the question's longest take.
   */
  recordingWindow?: (nodeId: string) => RecordingWindow | undefined;
  /** The server's clock in ms, so a skewed device clock can't move the countdowns. */
  serverNow?: () => number;
  /** The student's Google sign-in email, so a Doc opens as that account rather than Google's first one. */
  driveAccount?: string | null;
}

const NO_FILES: AnswerFiles = { file: () => undefined };

const AnswerFilesContext = createContext<AnswerFiles>(NO_FILES);

/** Supplies a run's answer files to the essay and speaking renderers below it. */
export function AnswerFilesProvider({ value, children }: { value: AnswerFiles; children: ReactNode }) {
  return <AnswerFilesContext.Provider value={value}>{children}</AnswerFilesContext.Provider>;
}

/** The runner's answer files, or the inline default. */
export function useAnswerFiles(): AnswerFiles {
  return useContext(AnswerFilesContext);
}

/** `url` with Google's `authuser` set to `account`, when one is given. */
function withAuthUser(url: string, account?: string | null): string {
  if (!account) return url;
  const target = new URL(url);
  // Google opens the first signed-in account (/u/0) otherwise, often a personal
  // one the file is not shared with: "Request access".
  target.searchParams.set("authuser", account);
  return target.toString();
}

/** Opens any Drive file in its own editor or viewer, as `account` when given. */
export function driveFileUrl(fileId: string, account?: string | null): string {
  return withAuthUser(`https://drive.google.com/open?id=${encodeURIComponent(fileId)}`, account);
}

/** Google's Docs editor for a Doc, as `account` when given: the address a frame can show. */
export function docsEditorUrl(fileId: string, account?: string | null): string {
  return withAuthUser(`https://docs.google.com/document/d/${encodeURIComponent(fileId)}/edit`, account);
}

/** A sign-in user's email for Google's `authuser`: `email`, else an email-shaped `username`; null for neither. */
export function driveAccountOf(user: unknown): string | null {
  if (!user || typeof user !== "object") return null;
  const { email, username } = user as { email?: unknown; username?: unknown };
  if (typeof email === "string" && email.includes("@")) return email;
  return typeof username === "string" && username.includes("@") ? username : null;
}

type UaDataNavigator = Navigator & { userAgentData?: { brands?: { brand: string }[] } };

/**
 * Whether this browser can show Google's editor in a frame: desktop Chrome or
 * Edge, which send Google's sign-in cookies to a frame. Phones, tablets,
 * Safari, Firefox and Brave block them, so a Doc there opens in a new tab.
 */
export function canEmbedDrive(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(max-width: 767px), (pointer: coarse)").matches) return false;
  // Only Chromium browsers send client hints; Safari and Firefox have none and fall through to false.
  const brands = (navigator as UaDataNavigator).userAgentData?.brands ?? [];
  if (brands.some((entry) => /Brave/i.test(entry.brand))) return false;
  return brands.some((entry) => /Chrom|Edge/i.test(entry.brand));
}
