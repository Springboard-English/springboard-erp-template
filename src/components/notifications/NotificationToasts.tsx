import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Bell, X } from "lucide-react";
import { cn } from "../../lib/utils";
import { useI18n } from "../../context/I18nContext";
import { touchHitArea } from "../../lib/touchTarget";
import { getNotificationPriorityKind, type UserNotification } from "../../api_calls/notifications";
import NotificationLink from "./NotificationLink";

/** How long a toast stays when nobody is pointing at it. */
export const TOAST_MS = 8_000;
/** Toasts shown at once; older ones wait their turn. */
const MAX_VISIBLE = 3;

export interface NotificationToastsProps {
    /** Notices that arrived while the app was open, oldest first. */
    notices: readonly UserNotification[];
    onClose: (key: string) => void;
}

/**
 * The notices that just arrived, as toasts in the top-right corner (full width
 * under the header on a phone). Drawn by `NotificationProvider`; closing one
 * only hides the toast, the notice stays unread in the centre.
 */
export default function NotificationToasts({ notices, onClose }: NotificationToastsProps) {
    if (notices.length === 0 || typeof document === "undefined") return null;
    return createPortal(
        <div
            role="region"
            aria-live="polite"
            data-testid="notification-toasts"
            // Below the phone header (h-14) and the desktop header row (h-12);
            // under the pending bar's z-[65] and the immediate dialog's z-[60].
            className="pointer-events-none fixed inset-x-3 top-[calc(3.5rem+0.5rem+env(safe-area-inset-top))] z-[55] flex flex-col gap-2 md:inset-x-auto md:right-6 md:top-14 md:w-96"
        >
            {notices.slice(-MAX_VISIBLE).map((n) => (
                <NotificationToast key={n.appsheet_key} notice={n} onClose={onClose} />
            ))}
        </div>,
        document.body,
    );
}

/** One toast; it closes itself after `TOAST_MS` unless hovered or focused. */
function NotificationToast({ notice, onClose }: { notice: UserNotification; onClose: (key: string) => void }) {
    const { t } = useI18n();
    const [held, setHeld] = useState(false);
    const close = useRef(onClose);
    close.current = onClose;
    const key = notice.appsheet_key;

    useEffect(() => {
        if (held) return;
        const timer = window.setTimeout(() => close.current(key), TOAST_MS);
        return () => window.clearTimeout(timer);
    }, [held, key]);

    const urgent = getNotificationPriorityKind(notice.priority) === "urgent";
    const Icon = urgent ? AlertTriangle : Bell;

    return (
        <div
            role="status"
            data-testid="notification-toast"
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-xl animate-in fade-in-0 slide-in-from-top-2",
                urgent ? "border-warning/40" : "border-border/70",
            )}
        >
            <span
                className={cn(
                    "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                    urgent ? "bg-warning-bg text-warning" : "bg-muted text-foreground",
                )}
            >
                <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug text-foreground">{notice.title}</p>
                {notice.description ? (
                    <p className="mt-0.5 line-clamp-3 text-sm text-muted-foreground">{notice.description}</p>
                ) : null}
                <NotificationLink link={notice.link} />
            </div>
            <button
                type="button"
                onClick={() => onClose(key)}
                className={`${touchHitArea} relative -mr-1 -mt-1 shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground`}
                aria-label={t("notification.closeToast")}
            >
                <X className="size-4" />
            </button>
        </div>
    );
}
