"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  UserCheck,
  UserCog,
  X,
  XCircle,
} from "lucide-react";
import { SuggestionOverrideDialog } from "@/components/morning-assignment/suggestion-override-dialog";
import {
  SuggestionScoreDetails,
  SuggestionStatusBadge,
} from "@/components/morning-assignment/suggestion-score-details";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketTypeBadge,
} from "@/components/tickets/ticket-badges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  ActionState,
  AssignmentSuggestionItem,
  OverrideSuggestionInput,
  RedistributionPreviewModel,
  Remote,
  TechnicianCapabilities,
  TechnicianOperationRow,
} from "@/phase3-proposal/contracts";

export interface TechnicianRedistributionDialogProps {
  isOpen: boolean;
  technician: TechnicianOperationRow | null;
  previewState: Remote<RedistributionPreviewModel>;
  availableTechnicians: readonly TechnicianOperationRow[];
  capabilities?: Partial<Pick<TechnicianCapabilities, "redistribute">>;
  confirmAction?: ActionState;
  onClose: () => void;
  onConfirmRedistribution?: (technicianId: string, batchId: string) => Promise<void>;
  onOverrideSuggestion?: (input: OverrideSuggestionInput) => Promise<void>;
  onRejectSuggestion?: (suggestionId: string) => Promise<void>;
}

function TechnicianRedistributionDialogBody({
  technician,
  previewState,
  availableTechnicians,
  capabilities,
  confirmAction,
  onClose,
  onBusyChange,
  onConfirmRedistribution,
  onOverrideSuggestion,
  onRejectSuggestion,
}: Omit<TechnicianRedistributionDialogProps, "isOpen" | "technician"> & {
  technician: TechnicianOperationRow;
  onBusyChange: (busy: boolean) => void;
}) {
  const [explicitAck, setExplicitAck] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState<AssignmentSuggestionItem | null>(null);
  const [localConfirmPending, setLocalConfirmPending] = useState(false);
  const [localConfirmError, setLocalConfirmError] = useState<string | null>(null);
  const [rejectingSuggestionId, setRejectingSuggestionId] = useState<string | null>(null);
  const [localRejectError, setLocalRejectError] = useState<string | null>(null);
  const confirmInFlightRef = useRef(false);
  const rejectInFlightRef = useRef(false);

  const canRedistribute = capabilities?.redistribute === true;
  const isConfirming = Boolean(confirmAction?.pending) || localConfirmPending;
  const anyBusy = isConfirming || rejectingSuggestionId !== null;
  const activeError =
    localConfirmError ??
    localRejectError ??
    confirmAction?.conflict ??
    confirmAction?.error ??
    null;

  useEffect(() => {
    onBusyChange(anyBusy);
    return () => onBusyChange(false);
  }, [anyBusy, onBusyChange]);

  const readyPreview = previewState.kind === "ready" ? previewState.value : null;
  const suggestions = readyPreview?.batch.suggestions ?? [];
  const proposedCount = suggestions.filter((s) => s.status === "PROPOSED").length;

  const canConfirm =
    canRedistribute &&
    Boolean(onConfirmRedistribution) &&
    Boolean(readyPreview) &&
    explicitAck &&
    !anyBusy;

  const handleConfirm = async () => {
    if (!canConfirm || !readyPreview || !onConfirmRedistribution || confirmInFlightRef.current)
      return;
    try {
      confirmInFlightRef.current = true;
      setLocalConfirmPending(true);
      setLocalConfirmError(null);
      await onConfirmRedistribution(technician.id, readyPreview.batch.id);
    } catch (err) {
      setLocalConfirmError(err instanceof Error ? err.message : "تعذر تأكيد إعادة توزيع التذاكر.");
    } finally {
      confirmInFlightRef.current = false;
      setLocalConfirmPending(false);
    }
  };

  const handleReject = async (suggestionId: string) => {
    if (!canRedistribute || !onRejectSuggestion || anyBusy || rejectInFlightRef.current) return;
    try {
      rejectInFlightRef.current = true;
      setRejectingSuggestionId(suggestionId);
      setLocalRejectError(null);
      await onRejectSuggestion(suggestionId);
    } catch (err) {
      setLocalRejectError(err instanceof Error ? err.message : "تعذر استبعاد المقترح.");
    } finally {
      rejectInFlightRef.current = false;
      setRejectingSuggestionId(null);
    }
  };

  return (
    <>
      <DialogContent
        dir="rtl"
        className="max-h-[90vh] max-w-2xl overflow-y-auto rounded-2xl"
        data-testid="technician-redistribution-dialog"
      >
        <DialogHeader className="text-start sm:text-start">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="size-5 text-teal-600" aria-hidden="true" />
            <DialogTitle>معاينة إعادة توزيع التذاكر المفتوحة (ON_LEAVE)</DialogTitle>
          </div>
          <DialogDescription>
            مراجعة البدائل المقترحة لتذاكر الفني <strong>{technician.name}</strong> قبل تأكيد تحويله
            إلى إجازة. لا تتغير حالة التذاكر أو الفني إلا بعد التأكيد الصريح.
          </DialogDescription>
        </DialogHeader>

        {!canRedistribute && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
            data-testid="redistribution-forbidden-alert"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>غير مصرح بتنفيذ إعادة توزيع تذاكر الفنيين.</span>
          </div>
        )}

        {activeError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
            data-testid="redistribution-error-alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{activeError}</span>
          </div>
        )}

        {previewState.kind === "loading" && (
          <LoadingState label="جارٍ تجهيز معاينة إعادة التوزيع..." />
        )}

        {previewState.kind === "error" && (
          <ErrorState message={previewState.message} onRetry={previewState.retry} />
        )}

        {previewState.kind === "empty" && (
          <EmptyState
            title="لا توجد تذاكر مفتوحة لإعادة التوزيع"
            description="لا يحمل هذا الفني تذاكر بحالة ASSIGNED أو IN_PROGRESS حالياً."
          />
        )}

        {readyPreview && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
              عدد المقترحات الجاهزة للتأكيد:{" "}
              <strong className="text-foreground">{proposedCount}</strong> • تذاكر تعذر إيجاد بديل
              لها:{" "}
              <strong className="text-foreground">
                {readyPreview.batch.unplacedTicketIds.length}
              </strong>
            </div>

            {suggestions.length > 0 && (
              <div className="space-y-2.5" data-testid="redistribution-suggestions-list">
                {suggestions.map((item) => {
                  const affected = readyPreview.affectedTickets?.find(
                    (t) => t.id === item.ticketId
                  );
                  const ticketNumber =
                    item.ticketNumber ??
                    item.ticket?.ticketNumber ??
                    affected?.ticketNumber ??
                    item.ticketId;
                  const ticketType = item.ticketType ?? item.ticket?.type ?? affected?.type;
                  const ticketPriority =
                    item.ticketPriority ?? item.ticket?.priority ?? affected?.priority;
                  const ticketStatus = item.ticket?.status ?? affected?.status;
                  const suggestedName =
                    item.suggestedTechnicianName ??
                    availableTechnicians.find((t) => t.id === item.suggestedTechnicianId)?.name ??
                    "اسم غير متاح";
                  const confirmedName = item.confirmedTechnicianId
                    ? (item.confirmedTechnicianName ??
                      availableTechnicians.find((t) => t.id === item.confirmedTechnicianId)?.name ??
                      "اسم غير متاح")
                    : null;
                  const displayTechName = confirmedName ?? suggestedName;

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-border bg-card p-3.5 space-y-2"
                      data-testid={`redistribution-item-${item.id}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span dir="ltr" className="font-mono text-xs font-bold text-foreground">
                            {ticketNumber}
                          </span>
                          {ticketStatus && <TicketStatusBadge status={ticketStatus} />}
                          {ticketType && <TicketTypeBadge type={ticketType} />}
                          {ticketPriority && <TicketPriorityBadge priority={ticketPriority} />}
                          <SuggestionStatusBadge status={item.status} />
                        </div>

                        <div
                          className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                          data-testid={`redistribution-tech-${item.id}`}
                        >
                          <UserCheck className="size-3.5 text-teal-600" aria-hidden="true" />
                          <span>{displayTechName}</span>
                        </div>
                      </div>

                      <SuggestionScoreDetails scoreDetails={item.scoreDetails} />

                      {item.overrideReason && (
                        <p
                          className="text-[11px] text-indigo-700 dark:text-indigo-300"
                          data-testid={`redistribution-override-reason-${item.id}`}
                        >
                          سبب التجاوز: {item.overrideReason}
                        </p>
                      )}

                      {item.status === "PROPOSED" &&
                        canRedistribute &&
                        (onOverrideSuggestion || onRejectSuggestion) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {onOverrideSuggestion && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={anyBusy}
                                onClick={() => setOverrideTarget(item)}
                                data-testid={`redistribution-override-${item.id}`}
                              >
                                <UserCog className="me-1 size-3.5" aria-hidden="true" />
                                تغيير البديل
                              </Button>
                            )}
                            {onRejectSuggestion && (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={anyBusy}
                                onClick={() => void handleReject(item.id)}
                                data-testid={`redistribution-reject-${item.id}`}
                              >
                                {rejectingSuggestionId === item.id ? (
                                  <Loader2
                                    className="me-1 size-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <XCircle className="me-1 size-3.5" aria-hidden="true" />
                                )}
                                استبعاد
                              </Button>
                            )}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            )}

            {readyPreview.batch.unplacedTicketIds.length > 0 && (
              <div
                className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 space-y-1.5"
                data-testid="redistribution-unplaced-panel"
              >
                <p className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
                  تذاكر تعذر اقتراح بديل متاح لها ({readyPreview.batch.unplacedTicketIds.length})
                </p>
                <ul className="list-disc ps-5 font-mono text-[11px]" dir="ltr">
                  {readyPreview.batch.unplacedTicketIds.map((id) => (
                    <li key={id}>{id}</li>
                  ))}
                </ul>
              </div>
            )}

            {canRedistribute && (
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-muted/20 p-3 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={explicitAck}
                  disabled={anyBusy}
                  onChange={(e) => setExplicitAck(e.target.checked)}
                  className="mt-0.5 size-4 accent-teal-600"
                  data-testid="redistribution-explicit-ack"
                />
                <span>
                  أؤكد مراجعة خطة إعادة التوزيع أعلاه واعتماد تحويل الفني إلى إجازة (ON_LEAVE)
                  وإشعار الفنيين المعنيين.
                </span>
              </label>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={anyBusy}
            onClick={onClose}
            data-testid="redistribution-cancel-btn"
          >
            <X className="me-1.5 size-4" aria-hidden="true" />
            إلغاء
          </Button>
          {canRedistribute && readyPreview && (
            <Button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="redistribution-confirm-btn"
            >
              {isConfirming ? (
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="me-1.5 size-4" aria-hidden="true" />
              )}
              {isConfirming ? "جارٍ التنفيذ..." : "تأكيد إعادة التوزيع"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>

      <SuggestionOverrideDialog
        isOpen={Boolean(overrideTarget)}
        suggestion={overrideTarget}
        technicians={availableTechnicians.filter((t) => t.id !== technician.id)}
        isSubmitting={anyBusy}
        onClose={() => setOverrideTarget(null)}
        onSubmit={async (input) => {
          if (!onOverrideSuggestion) return;
          await onOverrideSuggestion(input);
          setOverrideTarget(null);
        }}
      />
    </>
  );
}

export function TechnicianRedistributionDialog({
  isOpen,
  technician,
  ...rest
}: TechnicianRedistributionDialogProps) {
  const bodyBusyRef = useRef(false);
  const handleBusyChange = useCallback((nextBusy: boolean) => {
    bodyBusyRef.current = nextBusy;
  }, []);

  if (!isOpen || !technician) return null;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open, eventDetails) => {
        if (!open) {
          if (rest.confirmAction?.pending || bodyBusyRef.current) {
            eventDetails?.cancel();
            return;
          }
          rest.onClose();
        }
      }}
    >
      <TechnicianRedistributionDialogBody
        key={technician.id}
        technician={technician}
        onBusyChange={handleBusyChange}
        {...rest}
      />
    </Dialog>
  );
}
