import type { CollectionInfo } from "./api";

/**
 * A part or section as its heading drop-down edits it: the fields of the
 * import's `ExtractedCollection` it reads, so an app's saved collections can
 * fill it too.
 */
export interface SettingsCollection {
  ref: string;
  title: string | null;
  passage_title: string | null;
  passage: string[] | null;
  info: CollectionInfo | null;
  /** A part's timers on its test; left out where the screen doesn't set them. */
  timers?: { limitMinutes: string; prepMinutes: string };
}
