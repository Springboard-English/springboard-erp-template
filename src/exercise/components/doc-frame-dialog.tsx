import { ExternalLink } from "lucide-react";

import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { useI18n } from "../../context/I18nContext";
import { docsEditorUrl, driveFileUrl } from "../lib/answer-files";

/** A Doc the dialog shows: its Drive id and the heading above it. */
export interface DocFrameFile {
  fileId: string;
  title: string;
}

/**
 * A Google Doc opened inside the app, nearly full screen, with a way out to
 * Google in the header. Only for a browser `canEmbedDrive` allows: elsewhere
 * Google's sign-in can't reach the frame.
 */
export function DocFrameDialog({
  file,
  account,
  onClose,
}: {
  file: DocFrameFile | null;
  account?: string | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={file !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="flex h-[92dvh] w-[95vw] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-[95vw]"
      >
        <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b py-2 pl-4 pr-12 text-left">
          <DialogTitle className="min-w-0 flex-1 truncate text-base">{file?.title}</DialogTitle>
          {file ? (
            <Button type="button" variant="outline" size="sm" asChild>
              <a href={driveFileUrl(file.fileId, account)} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-4" />
                {t("exercise.essayDoc.openInGoogle", "Open in Google Docs")}
              </a>
            </Button>
          ) : null}
        </DialogHeader>
        {file ? (
          <iframe
            key={file.fileId}
            src={docsEditorUrl(file.fileId, account)}
            title={file.title}
            className="min-h-0 w-full flex-1 bg-white"
            allow="clipboard-write; fullscreen"
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
