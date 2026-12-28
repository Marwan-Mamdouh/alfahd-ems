"use client";

import { AlertTriangle, MapPin, UserPlus } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { TicketPriorityBadge, TicketTypeBadge } from "@/components/tickets/ticket-badges";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { Remote, TicketRow } from "@/phase3-proposal/contracts";

export interface UnplacedTicketsDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  unplacedTicketIds: readonly string[];
  detailsState?: Remote<readonly TicketRow[]>;
  canManualAssign?: boolean;
  canEditCustomerGps?: boolean;
  onManualAssign?: (ticketId: string, ticket?: TicketRow) => void;
  onEditCustomerGps?: (customerId: string, ticket?: TicketRow) => void;
}

export function UnplacedTicketsDrawer({
  isOpen,
  onOpenChange,
  unplacedTicketIds,
  detailsState,
  canManualAssign = false,
  canEditCustomerGps = false,
  onManualAssign,
  onEditCustomerGps,
}: UnplacedTicketsDrawerProps) {
  const detailsById = new Map<string, TicketRow>();
  if (detailsState?.kind === "ready") {
    for (const row of detailsState.value) {
      detailsById.set(row.id, row);
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        dir="rtl"
        className="w-full overflow-y-auto sm:max-w-lg"
        data-testid="unplaced-tickets-drawer"
      >
        <SheetHeader className="border-b pb-4 text-start">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-amber-600" aria-hidden="true" />
            <SheetTitle>تذاكر لم تُوزّع تلقائياً ({unplacedTicketIds.length})</SheetTitle>
          </div>
          <SheetDescription>
            تبقى هذه التذاكر في حالة PENDING للمعالجة اليدوية من خدمة العملاء (مثل غياب إحداثيات GPS
            أو اكتمال السعة اليومية).
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-3 p-4">
          {detailsState?.kind === "loading" && (
            <LoadingState label="جارٍ تحميل تفاصيل التذاكر غير الموزعة..." />
          )}

          {detailsState?.kind === "error" && (
            <ErrorState message={detailsState.message} onRetry={detailsState.retry} />
          )}

          {unplacedTicketIds.length === 0 ? (
            <EmptyState
              title="لا توجد تذاكر غير موزعة"
              description="تم تضمين جميع التذاكر المؤهلة في مقترحات هذه الدفعة."
            />
          ) : (
            <ul className="space-y-3" data-testid="unplaced-tickets-list">
              {unplacedTicketIds.map((ticketId) => {
                const detail = detailsById.get(ticketId);
                return (
                  <li
                    key={ticketId}
                    className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/40 dark:bg-amber-950/20 space-y-2.5"
                    data-testid={`unplaced-ticket-item-${ticketId}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-xs font-bold text-foreground">
                          {detail?.ticketNumber ?? ticketId}
                        </span>
                        {detail && (
                          <>
                            <TicketTypeBadge type={detail.type} />
                            <TicketPriorityBadge priority={detail.priority} />
                          </>
                        )}
                      </div>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                        PENDING
                      </span>
                    </div>

                    {detail && detail.customer ? (
                      <div className="space-y-1 text-xs">
                        <p className="font-medium text-foreground">{detail.customer.name}</p>
                        <p className="text-muted-foreground">{detail.customer.address}</p>
                        {(detail.customer.gpsLat === null || detail.customer.gpsLng === null) && (
                          <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            إحداثيات GPS للعميل غير مسجلة.
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        تفاصيل التذكرة غير متوفرة حالياً (المعرّف:{" "}
                        <span dir="ltr" className="font-mono">
                          {ticketId}
                        </span>
                        ).
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canManualAssign && onManualAssign && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onManualAssign(ticketId, detail)}
                          data-testid={`unplaced-manual-assign-${ticketId}`}
                        >
                          <UserPlus className="me-1.5 size-3.5" aria-hidden="true" />
                          تعيين يدوي
                        </Button>
                      )}

                      {canEditCustomerGps && detail?.customer?.id && onEditCustomerGps && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (detail.customer?.id) {
                              onEditCustomerGps(detail.customer.id, detail);
                            }
                          }}
                          data-testid={`unplaced-edit-gps-${ticketId}`}
                        >
                          <MapPin className="me-1.5 size-3.5" aria-hidden="true" />
                          تعديل موقع العميل (GPS)
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
