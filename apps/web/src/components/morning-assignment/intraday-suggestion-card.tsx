"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  UserCheck,
  UserCog,
  XCircle,
} from "lucide-react";
import { TicketStatus } from "@alfahd/types";
import { Button } from "@/components/ui/button";
import type {
  AssignmentSuggestionItem,
  MorningAssignmentCapabilities,
  OverrideSuggestionInput,
  TechnicianOperationRow,
} from "@/phase3-proposal/contracts";
import { SuggestionOverrideDialog } from "./suggestion-override-dialog";
import { SuggestionScoreDetails, SuggestionStatusBadge } from "./suggestion-score-details";

export interface IntradaySuggestionCardProps {
  suggestion: AssignmentSuggestionItem | null;
  ticketStatus: TicketStatus;
  technicians: readonly TechnicianOperationRow[];
  capabilities?: Partial<
    Pick<MorningAssignmentCapabilities, "confirmBatch" | "overrideSuggestion" | "rejectSuggestion">
  >;
  actionPending?: boolean;
  actionError?: string | null;
  onConfirm?: (suggestionId: string) => Promise<void>;
  onOverride?: (input: OverrideSuggestionInput) => Promise<void>;
  onReject?: (suggestionId: string) => Promise<void>;
}

export function IntradaySuggestionCard({
  suggestion,
  ticketStatus,
  technicians,
  capabilities,
  actionPending = false,
  actionError = null,
  onConfirm,
  onOverride,
  onReject,
}: IntradaySuggestionCardProps) {
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [localPending, setLocalPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  // Only applicable to PENDING tickets with an active suggestion
  if (!suggestion || ticketStatus !== TicketStatus.PENDING) {
    return null;
  }

  const isProposed = suggestion.status === "PROPOSED";
  const busy = actionPending || localPending;
  const activeError = localError ?? actionError;

  const canConfirm = isProposed && capabilities?.confirmBatch === true && Boolean(onConfirm);
  const canOverride =
    isProposed && capabilities?.overrideSuggestion === true && Boolean(onOverride);
  const canReject = isProposed && capabilities?.rejectSuggestion === true && Boolean(onReject);

  const resolvedTechName =
    suggestion.suggestedTechnicianName ??
    technicians.find((t) => t.id === suggestion.suggestedTechnicianId)?.name ??
    "اسم غير متاح";

  const handleConfirm = async () => {
    if (!canConfirm || !onConfirm || busy || submittingRef.current) return;
    try {
      submittingRef.current = true;
      setLocalPending(true);
      setLocalError(null);
      await onConfirm(suggestion.id);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "تعذر تأكيد المقترح.");
    } finally {
      submittingRef.current = false;
      setLocalPending(false);
    }
  };

  const handleReject = async () => {
    if (!canReject || !onReject || busy || submittingRef.current) return;
    try {
      submittingRef.current = true;
      setLocalPending(true);
      setLocalError(null);
      await onReject(suggestion.id);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "تعذر رفض المقترح.");
    } finally {
      submittingRef.current = false;
      setLocalPending(false);
    }
  };

  const handleOverride = async (input: OverrideSuggestionInput) => {
    if (!canOverride || !onOverride) return;
    await onOverride(input);
    setOverrideOpen(false);
  };

  return (
    <div
      dir="rtl"
      className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 shadow-xs dark:border-teal-900/50 dark:bg-teal-950/25 space-y-3"
      data-testid="intraday-suggestion-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <h3 className="text-sm font-bold text-foreground">
            مقترح التعيين الفوري أثناء العمل (INTRADAY)
          </h3>
        </div>
        <SuggestionStatusBadge status={suggestion.status} />
      </div>

      <p className="text-xs text-muted-foreground">
        اقتراح استرشادي (تأكيد يدوي فقط بدون اعتماد تلقائي): الفني المقترح{" "}
        <span className="inline-flex items-center gap-1 font-bold text-foreground">
          <UserCheck className="size-3.5 text-teal-600" aria-hidden="true" />
          {resolvedTechName}
        </span>
      </p>

      <SuggestionScoreDetails
        scoreDetails={suggestion.scoreDetails}
        testId="intraday-score-details"
      />

      {suggestion.overrideReason && (
        <p className="text-xs text-foreground/90">سبب التجاوز: {suggestion.overrideReason}</p>
      )}

      {activeError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-2.5 text-xs text-destructive"
          data-testid="intraday-suggestion-error"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      )}

      {isProposed && (canConfirm || canOverride || canReject) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {canConfirm && (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={handleConfirm}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="intraday-confirm-btn"
            >
              {busy ? (
                <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="me-1.5 size-3.5" aria-hidden="true" />
              )}
              تأكيد التعيين
            </Button>
          )}

          {canOverride && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setOverrideOpen(true)}
              data-testid="intraday-override-open-btn"
            >
              <UserCog className="me-1.5 size-3.5" aria-hidden="true" />
              تغيير الفني (تجاوز)
            </Button>
          )}

          {canReject && (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={handleReject}
              data-testid="intraday-reject-btn"
            >
              <XCircle className="me-1.5 size-3.5" aria-hidden="true" />
              رفض المقترح
            </Button>
          )}
        </div>
      )}

      <SuggestionOverrideDialog
        isOpen={overrideOpen}
        suggestion={suggestion}
        technicians={technicians}
        isSubmitting={busy}
        onClose={() => setOverrideOpen(false)}
        onSubmit={handleOverride}
      />
    </div>
  );
}
