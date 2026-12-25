"use client";

import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";

export interface TrackingActiveTicketProps {
  ticketId: string | null | undefined;
  ticketNumber: string | null | undefined;
  canViewTicket?: boolean;
  onSelectTicket?: (ticketId: string, ticketNumber: string) => void;
  prefix: string;
  emptyLabel: string;
  linkTestId: string;
  readonlyTestId?: string;
  emptyTestId: string;
  leadingEmptyIcon?: ReactNode;
  size?: "sm" | "md";
}

/**
 * Shared 3-way active-ticket presenter (clickable ticket link, read-only label,
 * or empty state) used by both the map details card and technician list rows.
 */
export function TrackingActiveTicket({
  ticketId,
  ticketNumber,
  canViewTicket = false,
  onSelectTicket,
  prefix,
  emptyLabel,
  linkTestId,
  readonlyTestId,
  emptyTestId,
  leadingEmptyIcon,
  size = "md",
}: TrackingActiveTicketProps) {
  const isSmall = size === "sm";

  if (ticketId && ticketNumber) {
    if (canViewTicket && onSelectTicket) {
      return (
        <button
          type="button"
          onClick={() => onSelectTicket(ticketId, ticketNumber)}
          className={
            isSmall
              ? "inline-flex items-center gap-1 font-medium text-teal-700 hover:underline dark:text-teal-400"
              : "inline-flex items-center gap-1.5 font-semibold text-teal-700 hover:underline dark:text-teal-400"
          }
          data-testid={linkTestId}
        >
          <span>{prefix}</span>
          <span dir="ltr" className={isSmall ? "font-mono font-semibold" : "font-mono"}>
            {ticketNumber}
          </span>
          <ExternalLink className={isSmall ? "size-3" : "size-3.5"} aria-hidden="true" />
        </button>
      );
    }

    return (
      <span
        className={
          isSmall
            ? "text-indigo-700 dark:text-indigo-300"
            : "font-medium text-indigo-700 dark:text-indigo-300"
        }
        data-testid={readonlyTestId}
      >
        {prefix}{" "}
        <span dir="ltr" className={isSmall ? "font-mono font-semibold" : "font-mono"}>
          {ticketNumber}
        </span>
      </span>
    );
  }

  return (
    <span
      className={
        leadingEmptyIcon || isSmall
          ? "inline-flex items-center gap-1 text-muted-foreground"
          : "text-muted-foreground"
      }
      data-testid={emptyTestId}
    >
      {leadingEmptyIcon}
      <span>{emptyLabel}</span>
    </span>
  );
}
