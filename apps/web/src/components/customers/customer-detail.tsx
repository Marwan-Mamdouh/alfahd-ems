"use client";

import { ArrowRight, Edit, Info, MapPin, Phone } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import type {
  CustomerStubCapabilities,
  CustomerStubRow,
  Remote,
  TicketRow,
} from "@/phase3-proposal/contracts";
import { TicketStatusBadge, formatTicketDate } from "@/components/tickets/ticket-badges";
import { CustomerStatusBadge } from "./customer-status-badge";

export interface CustomerDetailProps {
  data: Remote<CustomerStubRow>;
  linkedTickets?: readonly TicketRow[];
  capabilities?: Partial<CustomerStubCapabilities>;
  onBack?: () => void;
  onEdit?: (customer: CustomerStubRow) => void;
}

export function CustomerDetail({
  data,
  linkedTickets = [],
  capabilities,
  onBack,
  onEdit,
}: CustomerDetailProps) {
  if (data.kind === "loading") {
    return <LoadingState label="جارٍ تحميل بيانات العميل..." />;
  }
  if (data.kind === "error") {
    return <ErrorState message={data.message} onRetry={data.retry} />;
  }
  if (data.kind === "empty") {
    return <EmptyState title="العميل غير موجود" />;
  }

  const customer = data.value;

  return (
    <div className="space-y-6" dir="rtl" data-testid="customer-detail-view">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onBack}
              aria-label="العودة لقائمة العملاء"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-foreground">{customer.name}</h2>
              <CustomerStatusBadge status={customer.status} />
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              سجل عميل مبدئي (M3a Customer Stub)
            </p>
          </div>
        </div>

        {capabilities?.edit && onEdit && (
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(customer)}>
            <Edit className="me-1.5 size-4" aria-hidden="true" />
            تعديل البيانات
          </Button>
        )}
      </div>

      {/* Explicit M3a vs M4 CRM Boundary Banner */}
      <div
        className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200"
        data-testid="customer-m3a-boundary-banner"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden="true" />
        <div>
          <p className="font-semibold">حدود سجل العميل المبدئي في المرحلة الثالثة (M3a)</p>
          <p className="mt-0.5">
            الحقول المعروضة تقتصر على الاسم والهاتف والعنوان وإحداثيات الموقع والحالة. بيانات الرقم
            القومي وباقات الاشتراك والفواتير والتحرير التلقائي لعنوان IP مؤجلة إلى{" "}
            <strong>M4 CRM</strong> وفق <code>PLAN.md</code>.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-card p-5 shadow-xs sm:grid-cols-3">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">رقم الهاتف</p>
          <p className="flex items-center gap-1.5 font-mono text-sm font-semibold" dir="ltr">
            <Phone className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{customer.phone}</span>
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">العنوان</p>
          <p className="flex items-start gap-1.5 text-sm font-medium">
            <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{customer.address}</span>
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">الإحداثيات الجغرافية</p>
          {customer.gpsLat !== null && customer.gpsLng !== null ? (
            <p
              className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400"
              dir="ltr"
            >
              {customer.gpsLat.toFixed(4)}, {customer.gpsLng.toFixed(4)}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">غير مسجلة</p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          التذاكر المرتبطة ({linkedTickets.length})
        </h3>
        {linkedTickets.length === 0 ? (
          <p className="text-xs text-muted-foreground">لا توجد تذاكر مسجلة لهذا العميل.</p>
        ) : (
          <ul className="divide-y divide-border">
            {linkedTickets.map((ticket) => (
              <li
                key={ticket.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-mono font-bold text-teal-700 dark:text-teal-400">
                    {ticket.ticketNumber}
                  </span>
                  <TicketStatusBadge status={ticket.status} />
                </div>
                <span className="text-muted-foreground">{formatTicketDate(ticket.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
