import type { MouseEvent, ReactNode } from "react";
import { ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/context/I18nContext";
import { cn } from "@/lib/utils";

/** The look every list card shares: rounded, bordered, a soft shadow. */
export const CARD_SHELL_CLASS =
  "w-full rounded-2xl border border-border/70 bg-card p-4 text-left shadow-[0_2px_10px_-4px_rgba(0,0,0,0.1)]";

// A tap on one of the card's own controls (a record chevron, a link, a menu)
// belongs to that control, not to the card.
const INTERACTIVE = "a, button, input, select, textarea, label, [role='button'], [role='checkbox'], [role='menuitem'], [contenteditable='true']";

export interface OpenCardProps {
  /** Opens the card's record, usually its details page. */
  onOpen: () => void;
  children: ReactNode;
  /** The button's text; "View Details" by default. */
  openLabel?: string;
  /** Names the record for screen readers, as "View Details: <name>". */
  name?: string;
  className?: string;
}

/**
 * A list card that opens its record two ways: a tap anywhere on the card, and
 * a View Details button at its foot. The button is the one keyboard and
 * screen-reader route, so the card itself takes no focus. Controls inside the
 * card keep their own taps.
 */
export default function OpenCard({ onOpen, children, openLabel, name, className }: OpenCardProps) {
  const { t } = useI18n();
  const label = openLabel ?? t("openCard.viewDetails", "View Details");

  const onCardClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(INTERACTIVE)) return;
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
      <div className="min-w-0">{children}</div>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={name ? `${label}: ${name}` : undefined}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          {label}
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
