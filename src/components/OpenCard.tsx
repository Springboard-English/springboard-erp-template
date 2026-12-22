import { type ComponentProps, type MouseEvent, type ReactNode, useId } from "react";
import { ChevronRight } from "lucide-react";

import { touchHitArea } from "@/lib/touchTarget";
import { useI18n } from "@/context/I18nContext";
import { cn } from "@/lib/utils";

/** The look every list card shares: rounded, bordered, a soft shadow. */
export const CARD_SHELL_CLASS =
  "w-full rounded-2xl border border-border/70 bg-card p-4 text-left shadow-[0_2px_10px_-4px_rgba(0,0,0,0.1)]";

// "Details ›" as quiet muted text, not a button shape: the card is the big target.
const DETAILS_LINK_CLASS =
  "relative inline-flex cursor-pointer items-center gap-0.5 rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring";

// A tap on one of the card's own controls (a record chevron, a link, a menu)
// belongs to that control, not to the card.
const INTERACTIVE = [
  "a",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  "[contenteditable='true']",
  ...["button", "checkbox", "radio", "switch", "tab", "option", "menuitem", "menuitemcheckbox", "menuitemradio", "link", "slider", "combobox"].map(
    (role) => `[role='${role}']`,
  ),
].join(", ");

export interface OpenCardProps {
  /** Opens the card's record, usually its details page. */
  onOpen: () => void;
  children: ReactNode;
  /** The link's text; "Details" by default. */
  openLabel?: string;
  /** Names the record for screen readers, as "Details: <name>". */
  name?: string;
  /** The id of the card's title, for a name that is not plain text; `name` wins. */
  titleId?: string;
  className?: string;
}

/**
 * A list card that opens its record two ways: a tap anywhere on the card, and
 * a "Details ›" link at its foot. The link is the one keyboard and
 * screen-reader route, so the card itself takes no focus. Controls inside the
 * card keep their own taps.
 */
export default function OpenCard({ onOpen, children, openLabel, name, titleId, className }: OpenCardProps) {
  const { t } = useI18n();
  const buttonId = useId();
  const contentId = useId();
  const label = openLabel ?? t("openCard.details", "Details");

  const onCardClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    // React bubbles a click out of a portal (a menu, a dialog) to here, though it landed elsewhere.
    if (!event.currentTarget.contains(target)) return;
    // Only a control inside this card counts; `closest` would also find one the card sits in.
    const control = target.closest(INTERACTIVE);
    if (control && event.currentTarget.contains(control)) return;
    // A drag that selected text is a copy, not a tap.
    if (window.getSelection()?.toString()) return;
    onOpen();
  };

  return (
    <div
      data-slot="open-card"
      onClick={onCardClick}
      className={cn(CARD_SHELL_CLASS, "flex cursor-pointer flex-col gap-3 transition-colors hover:bg-muted/30", className)}
    >
      <div id={contentId} className="min-w-0">
        {children}
      </div>
      <div data-slot="open-card-action" className="flex justify-end">
        <DetailsLink
          id={buttonId}
          label={label}
          aria-label={name ? `${label}: ${name}` : undefined}
          aria-labelledby={!name && titleId ? `${buttonId} ${titleId}` : undefined}
          // With no name to give, the card's own text says which record this is.
          aria-describedby={!name && !titleId ? contentId : undefined}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        />
      </div>
    </div>
  );
}

export type DetailsLinkProps = Omit<ComponentProps<"button">, "children"> & {
  /** The text; "Details" by default. */
  label?: string;
};

/**
 * The quiet "Details ›" control at a card's foot, for a card that can't use
 * `OpenCard` (one drawn by its own panel). The caller stops the card's own
 * click from firing a second time.
 */
export function DetailsLink({ label, className, type = "button", ...props }: DetailsLinkProps) {
  const { t } = useI18n();
  return (
    <button type={type} className={cn(DETAILS_LINK_CLASS, touchHitArea, className)} {...props}>
      {label ?? t("openCard.details", "Details")}
      <ChevronRight className="size-4" aria-hidden="true" />
    </button>
  );
}
