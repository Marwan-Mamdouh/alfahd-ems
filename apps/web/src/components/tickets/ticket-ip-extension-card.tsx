"use client";

import { Network, Router as RouterIcon } from "lucide-react";
import { IpStatus, TicketStatus, TicketType } from "@alfahd/types";
import {
  IpArchivedStatusBadge,
  IpOperationalStatusBadge,
} from "@/components/ip-addresses/ip-status-badge";
import type { TicketIpSummary, TicketRouterSummary } from "@/phase3-proposal/contracts";

export interface TicketIpExtensionCardProps {
  ticketType: TicketType;
  ticketStatus: TicketStatus;
  assignedRouter: TicketRouterSummary | null;
  assignedIp: TicketIpSummary | null;
}

/**
 * Phase 3 IP & Hardware Extension Card inside Ticket Detail.
 * Reuses Phase 2 `IpOperationalStatusBadge` & `IpArchivedStatusBadge` without
 * duplicating `/ip-management` CRUD.
 */
export function TicketIpExtensionCard({
  ticketType,
  ticketStatus,
  assignedRouter,
  assignedIp,
}: TicketIpExtensionCardProps) {
  const isInstall = ticketType === TicketType.INSTALLATION;
  const isCompleted = ticketStatus === TicketStatus.COMPLETED;

  return (
    <div
      className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4"
      data-testid="ticket-ip-extension-card"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Network className="size-4 text-teal-600" aria-hidden="true" />
          <h3 className="text-sm font-bold text-foreground">
            الأصول المرتبطة وامتداد عناوين IP (M2b ↔ M3a)
          </h3>
        </div>
        {isInstall && (
          <span
            className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
            data-testid="ticket-ip-lifecycle-badge"
          >
            {isCompleted
              ? "تم ربط العميل عند الإغلاق"
              : assignedIp
                ? assignedIp.status === IpStatus.RESERVED
                  ? "محجوز أثناء التنفيذ — يُربط بالعميل عند الإغلاق"
                  : "مرتبط بالتذكرة"
                : "يُحجز بواسطة الفني أثناء التنفيذ"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Router Assignment Summary */}
        <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <RouterIcon className="size-3.5" aria-hidden="true" />
            <span>جهاز الراوتر المخصّص</span>
          </div>
          {assignedRouter ? (
            <>
              <p className="font-mono text-sm font-bold text-foreground" dir="ltr">
                {assignedRouter.serialNumber}
              </p>
              {(assignedRouter.productName || assignedRouter.status) && (
                <p className="text-xs text-muted-foreground" data-testid="ticket-router-metadata">
                  {[
                    assignedRouter.productName,
                    assignedRouter.status ? `الحالة: ${assignedRouter.status}` : null,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              لم يتم ربط جهاز راوتر بالتذكرة حتى الآن.
            </p>
          )}
        </div>

        {/* IP Address Summary (Reusing Phase 2 Badges) */}
        <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Network className="size-3.5" aria-hidden="true" />
            <span>عنوان IPv4 المرتبط</span>
          </div>
          {assignedIp ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-foreground" dir="ltr">
                  {assignedIp.address}
                </span>
                {(assignedIp.status !== undefined || assignedIp.isArchived !== undefined) && (
                  <div className="flex items-center gap-1.5" data-testid="ticket-ip-badges">
                    {assignedIp.status !== undefined && (
                      <IpOperationalStatusBadge status={assignedIp.status} />
                    )}
                    {assignedIp.isArchived !== undefined && (
                      <IpArchivedStatusBadge isArchived={assignedIp.isArchived} />
                    )}
                  </div>
                )}
              </div>
              {assignedIp.notes && (
                <p className="text-[11px] text-muted-foreground">{assignedIp.notes}</p>
              )}
              {isInstall && assignedIp.status === IpStatus.RESERVED && !isCompleted && (
                <p
                  className="text-[11px] text-teal-700 dark:text-teal-300"
                  data-testid="ticket-ip-lifecycle-note"
                >
                  تم حجز العنوان (RESERVED) بواسطة الفني أثناء التنفيذ عبر طلب التخصيص؛ عند الإغلاق
                  يربط الخادم معرّف العميل بهذا الحجز (UPDATE_METADATA).
                </p>
              )}
              {isInstall && assignedIp.status === IpStatus.RESERVED && isCompleted && (
                <p
                  className="text-[11px] text-emerald-700 dark:text-emerald-300"
                  data-testid="ticket-ip-lifecycle-note"
                >
                  العنوان محجوز (RESERVED) ومربوط بالعميل عند إغلاق التذكرة (UPDATE_METADATA).
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {isInstall && !isCompleted
                ? "لا يوجد عنوان IPv4 محجوز بعد؛ يحجز الفني العنوان (RESERVED) أثناء التنفيذ عبر POST /tickets/:id/allocate-ip."
                : "لا يوجد عنوان IPv4 مرتبط بهذه التذكرة حالياً."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
