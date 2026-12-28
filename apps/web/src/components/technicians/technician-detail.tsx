"use client";

import { ArrowLeftRight, ArrowRight, Building2, UserPlus } from "lucide-react";
import { UserStatus } from "@alfahd/types";
import { EmployeeAvatar } from "@/components/employees/employee-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketTypeBadge,
  formatTicketDate,
} from "@/components/tickets/ticket-badges";
import { Button } from "@/components/ui/button";
import type {
  Remote,
  TechnicianCapabilities,
  TechnicianDetailModel,
  TicketRow,
} from "@/phase3-proposal/contracts";
import { TechnicianCheckInBadge, TechnicianStatusBadge } from "./technician-availability-badge";

export interface TechnicianDetailProps {
  data: Remote<TechnicianDetailModel>;
  capabilities?: Partial<TechnicianCapabilities>;
  onBack?: () => void;
  onAssignTicket?: (technician: TechnicianDetailModel) => void;
  onRedistribute?: (technician: TechnicianDetailModel) => void;
  onSelectTicket?: (ticket: TicketRow) => void;
}

export function TechnicianDetail({
  data,
  capabilities,
  onBack,
  onAssignTicket,
  onRedistribute,
  onSelectTicket,
}: TechnicianDetailProps) {
  if (data.kind === "loading") {
    return <LoadingState label="جارٍ تحميل بيانات الفني..." />;
  }
  if (data.kind === "error") {
    return <ErrorState message={data.message} onRetry={data.retry} />;
  }
  if (data.kind === "empty") {
    return <EmptyState title="الفني غير موجود" />;
  }

  const tech = data.value;
  const canAssign =
    capabilities?.assignTicket === true &&
    tech.status === UserStatus.ACTIVE &&
    Boolean(onAssignTicket);
  const canRedistribute =
    capabilities?.redistribute === true &&
    (tech.status === UserStatus.ACTIVE ||
      (tech.status === UserStatus.ON_LEAVE && tech.assignedTicketsCount > 0)) &&
    Boolean(onRedistribute);

  return (
    <div className="space-y-6" dir="rtl" data-testid="technician-detail-view">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onBack}
              aria-label="العودة لقائمة الفنيين"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          )}
          <EmployeeAvatar photoUrl={tech.photoUrl} name={tech.name} size="lg" />
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-foreground">{tech.name}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <TechnicianStatusBadge status={tech.status} />
              <TechnicianCheckInBadge state={tech.checkInState} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAssign && onAssignTicket && (
            <Button
              type="button"
              size="sm"
              onClick={() => onAssignTicket(tech)}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="technician-detail-assign-btn"
            >
              <UserPlus className="me-1.5 size-4" aria-hidden="true" />
              تعيين تذكرة لهذا الفني
            </Button>
          )}
          {canRedistribute && onRedistribute && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onRedistribute(tech)}
              data-testid="technician-detail-redistribute-btn"
            >
              <ArrowLeftRight className="me-1.5 size-4 text-amber-600" aria-hidden="true" />
              تحويل لإجازة وإعادة التوزيع
            </Button>
          )}
        </div>
      </div>

      {tech.status !== UserStatus.ACTIVE && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          تنبيه التشغيل (M3b): هذا الفني في حالة{" "}
          <strong>{tech.status === UserStatus.ON_LEAVE ? "إجازة" : "غير نشط"}</strong>، لذا يُستثنى
          من التعيين اليدوي والتوزيع الصباحي المقترح.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs text-muted-foreground">المخزن التابع له</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold">
            <Building2 className="size-4 text-teal-600" aria-hidden="true" />
            <span>{tech.assignedWarehouseName ?? "غير مرتبط بمخزن"}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs text-muted-foreground">آخر تسجيل حضور</p>
          <p className="mt-1.5 text-sm font-semibold">{formatTicketDate(tech.lastCheckInAt)}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs text-muted-foreground">عدد التذاكر المعيّنة</p>
          <p className="mt-1.5 text-2xl font-bold">{tech.assignedTicketsCount}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          التذاكر المعيّنة ({tech.assignedTickets.length})
        </h3>
        {tech.assignedTickets.length === 0 ? (
          <p className="text-xs text-muted-foreground">لا توجد تذاكر معيّنة لهذا الفني حالياً.</p>
        ) : (
          <div className="divide-y divide-border">
            {tech.assignedTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {onSelectTicket ? (
                      <button
                        type="button"
                        onClick={() => onSelectTicket(ticket)}
                        dir="ltr"
                        className="font-mono text-xs font-bold text-teal-700 hover:underline dark:text-teal-400"
                      >
                        {ticket.ticketNumber}
                      </button>
                    ) : (
                      <span dir="ltr" className="font-mono text-xs font-bold">
                        {ticket.ticketNumber}
                      </span>
                    )}
                    <TicketStatusBadge status={ticket.status} />
                    <TicketTypeBadge type={ticket.type} />
                    <TicketPriorityBadge priority={ticket.priority} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {ticket.customer?.name ?? "—"} — {ticket.customer?.address ?? "—"}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatTicketDate(ticket.assignedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
