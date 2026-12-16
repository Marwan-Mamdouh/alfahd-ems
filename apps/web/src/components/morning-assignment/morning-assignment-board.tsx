"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  UserCheck,
} from "lucide-react";
import { UserStatus } from "@alfahd/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import {
  TicketPriorityBadge,
  TicketTypeBadge,
  formatTicketDate,
} from "@/components/tickets/ticket-badges";
import { Button } from "@/components/ui/button";
import type {
  MorningAssignmentBatch,
  MorningAssignmentCapabilities,
  MorningAssignmentSuggestionItem,
  Remote,
  TechnicianOperationRow,
} from "@/phase3-proposal/contracts";

export interface MorningAssignmentBoardProps {
  data: Remote<MorningAssignmentBatch>;
  technicians: readonly TechnicianOperationRow[];
  capabilities?: Partial<MorningAssignmentCapabilities>;
  confirmPending?: boolean;
  confirmError?: string | null;
  onConfirmBatch?: (batchId: string) => Promise<void>;
  onReassignSuggestion?: (suggestionId: string, technicianId: string) => Promise<void>;
}

export function MorningAssignmentBoard({
  data,
  technicians,
  capabilities,
  confirmPending = false,
  confirmError = null,
  onConfirmBatch,
  onReassignSuggestion,
}: MorningAssignmentBoardProps) {
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

  if (data.kind === "loading") {
    return <LoadingState label="جارٍ تحميل مقترحات التوزيع الصباحي..." />;
  }
  if (data.kind === "error") {
    return <ErrorState message={data.message} onRetry={data.retry} />;
  }
  if (data.kind === "empty") {
    return (
      <EmptyState
        title="لا توجد دفعة توزيع صباحي اليوم"
        description="لم يولّد الخادم مقترحات توزيع للتاريخ المحدد بعد."
      />
    );
  }

  const batch = data.value;
  const activeTechnicians = technicians.filter((t) => t.status === UserStatus.ACTIVE);
  const placeable = batch.suggestions.filter((s) => s.suggestionStatus !== "UNPLACEABLE");
  const unplaceable = batch.suggestions.filter((s) => s.suggestionStatus === "UNPLACEABLE");

  const canConfirm =
    capabilities?.confirmBatch === true &&
    !batch.isConfirmed &&
    placeable.length > 0 &&
    Boolean(onConfirmBatch);
  const canOverride =
    capabilities?.overrideSuggestion === true &&
    !batch.isConfirmed &&
    Boolean(onReassignSuggestion);

  const handleConfirm = async () => {
    if (!onConfirmBatch || confirmPending) return;
    await onConfirmBatch(batch.batchId);
    setConfirmDialogOpen(false);
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="morning-assignment-board">
      {/* Preliminary Governance Banner */}
      <div
        className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200"
        data-testid="morning-assignment-proposal-banner"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">
            مقترح واجهة مراجعة التوزيع الصباحي (M3b — بانتظار اعتماد معادلة التوازن وقواعد التجاوز)
          </p>
          <p>
            وفق <code>PLAN.md</code> §3 M3b: توليد المقترحات لا يُرسل إشعارات تلقائية ولا يُعتمد
            تلقائياً بمرور الوقت؛ يبدأ الإشعار فقط بعد تأكيد خدمة العملاء يدوياً.
          </p>
        </div>
      </div>

      {/* Batch Metadata & Confirm Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="size-4 text-teal-600" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">
              دفعة التوزيع ليوم <span dir="ltr">{batch.targetDate}</span>
            </h2>
            {batch.isConfirmed ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800"
                data-testid="batch-confirmed-badge"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                تم التأكيد وإرسال الإشعارات
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                data-testid="batch-pending-review-badge"
              >
                <Clock className="size-3.5" aria-hidden="true" />
                بانتظار مراجعة خدمة العملاء
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            الموعد المُكوّن: {batch.scheduleLabel} • وقت التوليد:{" "}
            {formatTicketDate(batch.generatedAt)}
          </p>
        </div>

        {canConfirm && (
          <div className="flex items-center gap-2">
            {confirmDialogOpen ? (
              <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-2">
                <span className="text-xs font-medium text-teal-900">
                  تأكيد اعتماد {placeable.length} تذاكر وإشعار الفنيين؟
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={confirmPending}
                  onClick={handleConfirm}
                  className="bg-teal-600 text-white hover:bg-teal-700"
                  data-testid="batch-confirm-submit-btn"
                >
                  {confirmPending && (
                    <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
                  )}
                  اعتماد الآن
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={confirmPending}
                  onClick={() => setConfirmDialogOpen(false)}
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
                تأكيد واعتماد الدفعة ({placeable.length})
              </Button>
            )}
          </div>
        )}
      </div>

      {confirmError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{confirmError}</span>
        </div>
      )}

      {/* Suggested Assignments */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          التذاكر المقترح توزيعها ({placeable.length})
        </h3>
        <div className="grid grid-cols-1 gap-3">
          {placeable.map((item) => (
            <SuggestionRowCard
              key={item.id}
              item={item}
              activeTechnicians={activeTechnicians}
              canOverride={canOverride}
              onReassign={onReassignSuggestion}
            />
          ))}
        </div>
      </div>

      {/* Unplaceable Tickets (Stay PENDING) */}
      <div className="space-y-3" data-testid="unplaceable-tickets-section">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
          <h3 className="text-sm font-bold text-foreground">
            تذاكر تعذر توزيعها تلقائياً وتبقى PENDING ({unplaceable.length})
          </h3>
        </div>
        {unplaceable.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
            تم اقتراح فني لجميع التذاكر المؤهلة في هذه الدفعة.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {unplaceable.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/40 dark:bg-amber-950/20"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="font-mono text-xs font-bold">
                      {item.ticket.ticketNumber}
                    </span>
                    <TicketTypeBadge type={item.ticket.type} />
                    <TicketPriorityBadge priority={item.ticket.priority} />
                  </div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    تبقى PENDING
                  </span>
                </div>
                <p className="mt-2 text-xs text-foreground">
                  {item.ticket.customer.name} — {item.ticket.customer.address}
                </p>
                {item.unplaceableReason && (
                  <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                    السبب: {item.unplaceableReason}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SuggestionRowCard({
  item,
  activeTechnicians,
  canOverride,
  onReassign,
}: {
  item: MorningAssignmentSuggestionItem;
  activeTechnicians: readonly TechnicianOperationRow[];
  canOverride: boolean;
  onReassign?: (suggestionId: string, technicianId: string) => Promise<void>;
}) {
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
      data-testid={`suggestion-card-${item.id}`}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">
            {item.ticket.ticketNumber}
          </span>
          <TicketTypeBadge type={item.ticket.type} />
          <TicketPriorityBadge priority={item.ticket.priority} />
          {item.suggestionStatus === "MODIFIED" && (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
              معدّلة يدوياً
            </span>
          )}
        </div>
        <p className="text-xs font-medium text-foreground">
          {item.ticket.customer.name} —{" "}
          <span className="text-muted-foreground">{item.ticket.customer.address}</span>
        </p>
        {item.distanceHintLabel && (
          <p className="text-[11px] text-muted-foreground">{item.distanceHintLabel}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <UserCheck className="size-4 text-teal-600" aria-hidden="true" />
          <span>{item.suggestedTechnician?.name ?? "غير محدد"}</span>
        </div>

        {canOverride && onReassign && (
          <select
            aria-label={`تعديل الفني المقترح للتذكرة ${item.ticket.ticketNumber}`}
            value={item.suggestedTechnician?.id ?? ""}
            onChange={(e) => {
              if (e.target.value) {
                void onReassign(item.id, e.target.value);
              }
            }}
            className="h-9 rounded-xl border border-input bg-background px-2.5 text-xs outline-none focus:border-teal-500"
            data-testid={`suggestion-reassign-${item.id}`}
          >
            <option value="" disabled>
              تغيير الفني (مقترح)
            </option>
            {activeTechnicians.map((tech) => (
              <option key={tech.id} value={tech.id}>
                {tech.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
