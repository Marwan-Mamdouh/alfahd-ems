import { AlertCircle, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/phase3-proposal/contracts";

export interface ActionFeedbackBannerProps {
  action?: ActionState;
  localError?: string | null;
  testId?: string;
  className?: string;
}

export function ActionFeedbackBanner({
  action,
  localError,
  testId,
  className,
}: ActionFeedbackBannerProps) {
  const conflictMessage = action?.conflict?.trim() || null;
  const activeError = conflictMessage || action?.error?.trim() || localError?.trim() || null;
  if (!activeError) return null;

  const isConflict = Boolean(conflictMessage);

  return (
    <div
      role="alert"
      data-variant={isConflict ? "conflict" : "error"}
      className={cn(
        isConflict
          ? "flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          : "flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive",
        className
      )}
      data-testid={testId}
    >
      {isConflict ? (
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      ) : (
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      )}
      <span>
        {isConflict && <strong>تعارض في البيانات: </strong>}
        {activeError}
      </span>
    </div>
  );
}
