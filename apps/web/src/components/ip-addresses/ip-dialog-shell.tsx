"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

export interface IpDialogShellProps {
  isOpen: boolean;
  onClose: () => void;
  titleId: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon: React.ReactNode;
  iconContainerClassName?: string;
  disableClose?: boolean;
  maxWidthClassName?: string;
  scrollBody?: boolean;
  footer?: React.ReactNode;
  testId: string;
  closeButtonTestId?: string;
  children: React.ReactNode;
}

export function IpDialogShell({
  isOpen,
  onClose,
  titleId,
  title,
  subtitle,
  icon,
  iconContainerClassName = "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300",
  disableClose = false,
  maxWidthClassName = "max-w-lg",
  scrollBody = false,
  footer,
  testId,
  closeButtonTestId,
  children,
}: IpDialogShellProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !disableClose) {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, disableClose, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      dir="rtl"
      data-testid={testId}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          "relative w-full rounded-2xl border bg-card p-6 shadow-2xl outline-none",
          scrollBody
            ? "max-h-[88vh] flex flex-col overflow-hidden"
            : "max-h-[90vh] overflow-y-auto",
          maxWidthClassName
        )}
      >
        {/* Header */}
        <div
          className={cn(
            "flex items-center justify-between border-b pb-4",
            scrollBody && "shrink-0"
          )}
        >
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                iconContainerClassName
              )}
            >
              {icon}
            </div>
            <div>
              <h2 id={titleId} className="text-lg font-bold text-foreground">
                {title}
              </h2>
              {subtitle && (
                <div className="text-xs text-muted-foreground">{subtitle}</div>
              )}
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disableClose}
            onClick={onClose}
            aria-label="إغلاق"
            className="text-muted-foreground hover:text-foreground"
            data-testid={closeButtonTestId}
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Body */}
        {scrollBody ? (
          <div className="mt-4 flex-1 overflow-y-auto space-y-4 pe-1">{children}</div>
        ) : (
          children
        )}

        {/* Optional Footer */}
        {footer && (
          <div className="mt-4 pt-3 border-t border-border flex justify-end shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
