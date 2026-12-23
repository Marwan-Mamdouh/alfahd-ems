"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Info,
  Loader2,
  Play,
  UserCheck,
  UserCog,
  XCircle,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import {
  TicketPriorityBadge,
  TicketTypeBadge,
  formatTicketDate,
} from "@/components/tickets/ticket-badges";
import { Button } from "@/components/ui/button";
import type {
  AssignmentSuggestionItem,
  MorningAssignmentBatch,
  MorningAssignmentCapabilities,
  OverrideSuggestionInput,
  Remote,
  TechnicianOperationRow,
  TicketRow,
} from "@/phase3-proposal/contracts";
import { SuggestionOverrideDialog } from "./suggestion-override-dialog";
import {
  BatchStatusBadge,
  SuggestionScoreDetails,
  SuggestionStatusBadge,
} from "./suggestion-score-details";
import { UnplacedTicketsDrawer } from "./unplaced-tickets-drawer";

export interface MorningAssignmentBoardProps {
  data: Remote<MorningAssignmentBatch>;
  technicians: readonly TechnicianOperationRow[];
  capabilities?: Partial<MorningAssignmentCapabilities>;
  runPending?: boolean;
  runError?: string | null;
  runConflict?: string | null;
  runSuccessMessage?: string | null;
  confirmPending?: boolean;
  confirmError?: string | null;
  rowActionPendingId?: string | null;
  rowActionError?: string | null;
  unplacedDetailsState?: Remote<readonly TicketRow[]>;
  canManualAssignUnplaced?: boolean;
  canEditCustomerGps?: boolean;
  onRunMorningBatch?: () => Promise<void>;
  onConfirmBatch?: (batchId: string) => Promise<void>;
  onConfirmSuggestion?: (suggestionId: string) => Promise<void>;
  onOverrideSuggestion?: (input: OverrideSuggestionInput) => Promise<void>;
  onRejectSuggestion?: (suggestionId: string) => Promise<void>;
  onManualAssignUnplaced?: (ticketId: string, ticket?: TicketRow) => void;
  onEditCustomerGps?: (customerId: string, ticket?: TicketRow) => void;
}

export function MorningAssignmentBoard({
  data,
  technicians,
  capabilities,
  runPending = false,
  runError = null,
  runConflict = null,
  runSuccessMessage = null,
  confirmPending = false,
  confirmError = null,
  rowActionPendingId = null,
  rowActionError = null,
  unplacedDetailsState,
  canManualAssignUnplaced = false,
  canEditCustomerGps = false,
  onRunMorningBatch,
  onConfirmBatch,
  onConfirmSuggestion,
  onOverrideSuggestion,
  onRejectSuggestion,
  onManualAssignUnplaced,
  onEditCustomerGps,
}: MorningAssignmentBoardProps) {
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [unplacedDrawerOpen, setUnplacedDrawerOpen] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState<AssignmentSuggestionItem | null>(null);
  const [localRunPending, setLocalRunPending] = useState(false);
  const [localRunError, setLocalRunError] = useState<string | null>(null);
  const [localConfirmPending, setLocalConfirmPending] = useState(false);
  const [localConfirmError, setLocalConfirmError] = useState<string | null>(null);
  const [localRowPendingId, setLocalRowPendingId] = useState<string | null>(null);
  const [localRowError, setLocalRowError] = useState<string | null>(null);
  const runInFlightRef = useRef(false);
  const confirmInFlightRef = useRef(false);
  const rowInFlightRef = useRef(false);

  const canRun = capabilities?.runBatch === true && Boolean(onRunMorningBatch);
  const isRunning = runPending || localRunPending;
  const activeRunError = localRunError ?? runConflict ?? runError;

  const handleRunBatch = async () => {
    if (!canRun || !onRunMorningBatch || isRunning || runInFlightRef.current) return;
    try {
      runInFlightRef.current = true;
      setLocalRunPending(true);
      setLocalRunError(null);
      await onRunMorningBatch();
    } catch (err) {
      setLocalRunError(err instanceof Error ? err.message : "تعذر تشغيل دفعة التوزيع الصباحي.");
    } finally {
      runInFlightRef.current = false;
      setLocalRunPending(false);
    }
  };

  const renderRunControls = () => (
    <div className="space-y-2">
      {canRun && (
        <Button
          type="button"
          variant="outline"
          disabled={isRunning}
          onClick={handleRunBatch}
          data-testid="morning-batch-run-btn"
        >
          {isRunning ? (
            <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="me-1.5 size-4 text-teal-600" aria-hidden="true" />
          )}
          {isRunning ? "جارٍ تشغيل الدفعة..." : "تشغيل التوزيع الصباحي يدوياً"}
        </Button>
      )}
    </div>
  );

  if (data.kind === "loading") {
    return <LoadingState label="جارٍ تحميل مقترحات التوزيع الصباحي..." />;
  }
  if (data.kind === "error") {
    return <ErrorState message={data.message} onRetry={data.retry} />;
  }
  if (data.kind === "empty") {
    return (
      <div className="space-y-4" dir="rtl">
        {activeRunError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
            data-testid="morning-batch-run-error"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{activeRunError}</span>
          </div>
        )}
        <EmptyState
          title="لا توجد دفعة توزيع صباحي اليوم"
          description="لم يولّد الخادم مقترحات توزيع للتاريخ المحدد بعد."
          action={canRun ? renderRunControls() : undefined}
        />
      </div>
    );
  }

  const batch = data.value;
  const suggestions = batch.suggestions ?? [];
  const proposedSuggestions = suggestions.filter((s) => s.status === "PROPOSED");
  const snapshotEntries = Object.entries(batch.technicianSnapshots);

  const canConfirmBatch =
    capabilities?.confirmBatch === true &&
    batch.status !== "COMPLETED" &&
    proposedSuggestions.length > 0 &&
    Boolean(onConfirmBatch);
  const canConfirmRow = capabilities?.confirmBatch === true && Boolean(onConfirmSuggestion);
  const canOverrideRow = capabilities?.overrideSuggestion === true && Boolean(onOverrideSuggestion);
  const canRejectRow = capabilities?.rejectSuggestion === true && Boolean(onRejectSuggestion);

  const isConfirmingBatch = confirmPending || localConfirmPending;
  const activeConfirmError = localConfirmError ?? confirmError;
  const activeRowError = localRowError ?? rowActionError;
  const activeRowPendingId = localRowPendingId ?? rowActionPendingId;

  const handleConfirmBatch = async () => {
    if (!canConfirmBatch || !onConfirmBatch || isConfirmingBatch || confirmInFlightRef.current) {
      return;
    }
    try {
      confirmInFlightRef.current = true;
      setLocalConfirmPending(true);
      setLocalConfirmError(null);
      await onConfirmBatch(batch.id);
      setConfirmDialogOpen(false);
    } catch (err) {
      setLocalConfirmError(err instanceof Error ? err.message : "تعذر تأكيد واعتماد الدفعة.");
    } finally {
      confirmInFlightRef.current = false;
      setLocalConfirmPending(false);
    }
  };

  const handleConfirmRow = async (suggestionId: string) => {
    if (!canConfirmRow || !onConfirmSuggestion || rowInFlightRef.current) return;
    try {
      rowInFlightRef.current = true;
      setLocalRowPendingId(suggestionId);
      setLocalRowError(null);
      await onConfirmSuggestion(suggestionId);
    } catch (err) {
      setLocalRowError(err instanceof Error ? err.message : "تعذر تأكيد المقترح.");
    } finally {
      rowInFlightRef.current = false;
      setLocalRowPendingId(null);
    }
  };

  const handleRejectRow = async (suggestionId: string) => {
    if (!canRejectRow || !onRejectSuggestion || rowInFlightRef.current) return;
    try {
      rowInFlightRef.current = true;
      setLocalRowPendingId(suggestionId);
      setLocalRowError(null);
      await onRejectSuggestion(suggestionId);
    } catch (err) {
      setLocalRowError(err instanceof Error ? err.message : "تعذر رفض المقترح.");
    } finally {
      rowInFlightRef.current = false;
      setLocalRowPendingId(null);
    }
  };

  const handleOverrideSubmit = async (input: OverrideSuggestionInput) => {
    if (!canOverrideRow || !onOverrideSuggestion) return;
    await onOverrideSuggestion(input);
    setOverrideTarget(null);
  };

  const effectiveUnplacedDetails: Remote<readonly TicketRow[]> | undefined =
    unplacedDetailsState ??
    (batch.unplacedTickets ? { kind: "ready", value: batch.unplacedTickets } : undefined);

  return (
    <div className="space-y-6" dir="rtl" data-testid="morning-assignment-board">
      {/* Suggest-then-Confirm Governance Notice */}
      <div
        className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200"
        data-testid="morning-assignment-proposal-banner"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">آلية التوزيع المقترح ثم التأكيد اليدوي (ADR 0001 — M3b)</p>
          <p>
            توليد المقترحات لا يُرسل إشعارات تلقائية ولا يُعتمد تلقائياً بمرور الوقت؛ لا يتم التعيين أو
            إرسال الإشعارات إلا بعد تأكيد خدمة العملاء يدوياً.
          </p>
        </div>
      </div>

      {/* Batch Metadata, Manual Run Trigger & Confirm Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="size-4 text-teal-600" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">
              دفعة التوزيع الصباحي ليوم <span dir="ltr">{batch.runDate}</span>
            </h2>
            <BatchStatusBadge status={batch.status} />
          </div>
          <p className="text-xs text-muted-foreground">
            وقت التوليد: {formatTicketDate(batch.createdAt)} • المُشغّل:{" "}
            {batch.triggeredByName ?? (batch.triggeredBy ? batch.triggeredBy : "جدولة تلقائية")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {renderRunControls()}

          <Button
            type="button"
            variant="outline"
            onClick={() => setUnplacedDrawerOpen(true)}
            data-testid="unplaced-tickets-trigger"
          >
            <AlertTriangle className="me-1.5 size-4 text-amber-600" aria-hidden="true" />
            تذاكر غير موزعة ({batch.unplacedTicketIds.length})
          </Button>

          {canConfirmBatch && (
            <div className="flex items-center gap-2">
              {confirmDialogOpen ? (
                <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-2">
                  <span className="text-xs font-medium text-teal-900">
                    تأكيد اعتماد {proposedSuggestions.length} مقترح وإشعار الفنيين؟
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isConfirmingBatch}
                    onClick={() => void handleConfirmBatch()}
                    className="bg-teal-600 text-white hover:bg-teal-700"
                    data-testid="batch-confirm-submit-btn"
                  >
                    {isConfirmingBatch && (
                      <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    )}
                    اعتماد الآن
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isConfirmingBatch}
                    onClick={() => {
                      setConfirmDialogOpen(false);
                      setLocalConfirmError(null);
                    }}
                  >
                    تراجع
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  onClick={() => setConfirmDialogOpen(true)}
                  className="bg-teal-600 text-white hover:bg-teal-700"
                  data-testid="batch-confirm-open-btn"
                >
                  <CheckCircle2 className="me-1.5 size-4" aria-hidden="true" />
                  تأكيد واعتماد الدفعة ({proposedSuggestions.length})
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {activeRunError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
          data-testid="morning-batch-run-error"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{activeRunError}</span>
        </div>
      )}

      {runSuccessMessage && !activeRunError && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          data-testid="morning-batch-run-success"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{runSuccessMessage}</span>
        </div>
      )}

      {(activeConfirmError || activeRowError) && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
          data-testid="morning-batch-action-error"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{activeConfirmError ?? activeRowError}</span>
        </div>
      )}

      {/* Technician Fairness Summary (`technicianSnapshots`) */}
      <section
        className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3"
        data-testid="technician-fairness-summary"
      >
        <div className="flex items-center gap-2">
          <BarChart3 className="size-4 text-teal-600" aria-hidden="true" />
          <h3 className="text-sm font-bold text-foreground">
            ملخص عدالة التوزيع للفنيين (لقطة التشغيل)
          </h3>
        </div>

        {snapshotEntries.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            لا تتوفر بيانات لقطة عدالة التوزيع لهذه الدفعة.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {snapshotEntries.map(([techId, snapshot]) => {
              const tech = technicians.find((t) => t.id === techId);
              return (
                <div
                  key={techId}
                  className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1.5"
                  data-testid={`fairness-snapshot-${techId}`}
                >
                  <p className="text-xs font-bold text-foreground">
                    {tech?.name ?? `فني (${techId})`}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                    <span>
                      تركيبات الشهر المكتملة:{" "}
                      <strong className="text-foreground">
                        {snapshot.monthlyCompletedInstalls}
                      </strong>
                    </span>
                    <span>
                      الحمل النشط وقت التشغيل:{" "}
                      <strong className="text-foreground">{snapshot.activeLoadAtRun}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Suggestions List */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          مقترحات التوزيع ({suggestions.length})
        </h3>
        {batch.suggestions === undefined ? (
          <p
            className="rounded-xl border border-dashed border-border bg-card p-4 text-xs text-muted-foreground"
            data-testid="morning-batch-suggestions-absent"
          >
            لم تُحمّل قائمة المقترحات التفصيلية لهذه الدفعة بعد.
          </p>
        ) : suggestions.length === 0 ? (
          <p
            className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground"
            data-testid="morning-batch-suggestions-empty"
          >
            لا توجد مقترحات توزيع مسجلة في هذه الدفعة.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {suggestions.map((item) => (
              <SuggestionRowCard
                key={item.id}
                item={item}
                technicians={technicians}
                canConfirm={canConfirmRow}
                canOverride={canOverrideRow}
                canReject={canRejectRow}
                rowBusy={activeRowPendingId === item.id || isConfirmingBatch}
                onConfirm={() => void handleConfirmRow(item.id)}
                onOpenOverride={() => setOverrideTarget(item)}
                onReject={() => void handleRejectRow(item.id)}
              />
            ))}
          </div>
        )}
      </div>

      <SuggestionOverrideDialog
        isOpen={Boolean(overrideTarget)}
        suggestion={overrideTarget}
        technicians={technicians}
        isSubmitting={Boolean(overrideTarget && activeRowPendingId === overrideTarget.id)}
        onClose={() => setOverrideTarget(null)}
        onSubmit={handleOverrideSubmit}
      />

      <UnplacedTicketsDrawer
        isOpen={unplacedDrawerOpen}
        onOpenChange={setUnplacedDrawerOpen}
        unplacedTicketIds={batch.unplacedTicketIds}
        detailsState={effectiveUnplacedDetails}
        canManualAssign={canManualAssignUnplaced}
        canEditCustomerGps={canEditCustomerGps}
        onManualAssign={onManualAssignUnplaced}
        onEditCustomerGps={onEditCustomerGps}
      />
    </div>
  );
}

function SuggestionRowCard({
  item,
  technicians,
  canConfirm,
  canOverride,
  canReject,
  rowBusy,
  onConfirm,
  onOpenOverride,
  onReject,
}: {
  item: AssignmentSuggestionItem;
  technicians: readonly TechnicianOperationRow[];
  canConfirm: boolean;
  canOverride: boolean;
  canReject: boolean;
  rowBusy: boolean;
  onConfirm: () => void;
  onOpenOverride: () => void;
  onReject: () => void;
}) {
  const isProposed = item.status === "PROPOSED";
  const ticketNumber = item.ticketNumber ?? item.ticket?.ticketNumber ?? item.ticketId;
  const ticketType = item.ticketType ?? item.ticket?.type;
  const ticketPriority = item.ticketPriority ?? item.ticket?.priority;

  const suggestedTechName =
    item.suggestedTechnicianName ??
    technicians.find((t) => t.id === item.suggestedTechnicianId)?.name ??
    item.suggestedTechnicianId;

  const confirmedTechName = item.confirmedTechnicianId
    ? (item.confirmedTechnicianName ??
      technicians.find((t) => t.id === item.confirmedTechnicianId)?.name ??
      item.confirmedTechnicianId)
    : null;

  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between"
      data-testid={`suggestion-card-${item.id}`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">
            {ticketNumber}
          </span>
          {ticketType && <TicketTypeBadge type={ticketType} />}
          {ticketPriority && <TicketPriorityBadge priority={ticketPriority} />}
          <SuggestionStatusBadge status={item.status} />
        </div>

        {item.ticket && (
          <p className="text-xs font-medium text-foreground">
            {item.ticket.customer.name} —{" "}
            <span className="text-muted-foreground">{item.ticket.customer.address}</span>
          </p>
        )}

        <SuggestionScoreDetails
          scoreDetails={item.scoreDetails}
          testId={`suggestion-score-${item.id}`}
        />

        {item.overrideReason && (
          <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
            سبب التجاوز: {item.overrideReason}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <UserCheck className="size-4 text-teal-600" aria-hidden="true" />
          <span>{confirmedTechName ?? suggestedTechName}</span>
        </div>

        {isProposed && (
          <div className="flex flex-wrap items-center gap-1.5">
            {canConfirm && (
              <Button
                type="button"
                size="sm"
                disabled={rowBusy}
                onClick={onConfirm}
                className="bg-teal-600 text-white hover:bg-teal-700"
                data-testid={`suggestion-confirm-${item.id}`}
              >
                {rowBusy ? (
                  <Loader2 className="me-1 size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="me-1 size-3.5" aria-hidden="true" />
                )}
                تأكيد
              </Button>
            )}

            {canOverride && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={rowBusy}
                onClick={onOpenOverride}
                data-testid={`suggestion-override-${item.id}`}
              >
                <UserCog className="me-1 size-3.5" aria-hidden="true" />
                تجاوز
              </Button>
            )}

            {canReject && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={rowBusy}
                onClick={onReject}
                data-testid={`suggestion-reject-${item.id}`}
              >
                <XCircle className="me-1 size-3.5" aria-hidden="true" />
                رفض
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
