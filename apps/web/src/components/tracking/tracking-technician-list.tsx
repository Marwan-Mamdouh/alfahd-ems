"use client";

import { Clock, ExternalLink, MapPinOff, Search } from "lucide-react";
import { EmployeeAvatar } from "@/components/employees/employee-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import { Input } from "@/components/ui/input";
import type {
  LiveTechnicianLocationViewModel,
  Remote,
  TrackingFilter,
} from "@/phase3-proposal/contracts";
import { hasValidCoordinates } from "./leaflet-constants";
import {
  TrackingAttendanceBadge,
  TrackingConnectionBadge,
  TrackingLocationUnavailableBadge,
} from "./tracking-status-badge";

export interface TrackingTechnicianListProps {
  data: Remote<readonly LiveTechnicianLocationViewModel[]>;
  filter: TrackingFilter;
  selectedTechnicianId: string | null;
  canViewTicket?: boolean;
  onFilterChange: (next: TrackingFilter) => void;
  onSelectTechnician: (technicianId: string) => void;
  onSelectTicket?: (ticketId: string, ticketNumber: string) => void;
}

export function TrackingTechnicianList({
  data,
  filter,
  selectedTechnicianId,
  canViewTicket = false,
  onFilterChange,
  onSelectTechnician,
  onSelectTicket,
}: TrackingTechnicianListProps) {
  return (
    <div
      dir="rtl"
      className="rounded-2xl border border-border bg-card shadow-xs"
      data-testid="tracking-technician-list"
    >
      <div className="space-y-2.5 border-b p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="text"
            value={filter.search ?? ""}
            onChange={(e) =>
              onFilterChange({
                ...filter,
                search: e.target.value || undefined,
              })
            }
            placeholder="بحث باسم الفني أو رقم التذكرة..."
            aria-label="بحث في قائمة التتبع"
            className="h-9 rounded-xl pe-3 ps-9 text-xs"
            data-testid="tracking-search-input"
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            aria-label="تصفية حسب حالة الاتصال"
            value={filter.connection ?? "ALL"}
            onChange={(e) =>
              onFilterChange({
                ...filter,
                connection: e.target.value as TrackingFilter["connection"],
              })
            }
            className="h-9 w-full rounded-xl border border-input bg-background px-2.5 text-xs font-medium"
            data-testid="tracking-connection-filter"
          >
            <option value="ALL">كل حالات الاتصال</option>
            <option value="ONLINE">متصل الآن</option>
            <option value="OFFLINE">غير متصل</option>
          </select>

          <select
            aria-label="تصفية حسب حالة الحضور"
            value={filter.checkedIn ?? "ALL"}
            onChange={(e) =>
              onFilterChange({
                ...filter,
                checkedIn: e.target.value as TrackingFilter["checkedIn"],
              })
            }
            className="h-9 w-full rounded-xl border border-input bg-background px-2.5 text-xs font-medium"
            data-testid="tracking-checkin-filter"
          >
            <option value="ALL">كل حالات الحضور</option>
            <option value="CHECKED_IN">مسجل حضور</option>
            <option value="NOT_CHECKED_IN">غير مسجل حضور</option>
          </select>
        </div>
      </div>

      <div className="max-h-[420px] overflow-y-auto p-2">
        {data.kind === "loading" && <LoadingState label="جارٍ تحميل قائمة الفنيين..." />}
        {data.kind === "error" && <ErrorState message={data.message} onRetry={data.retry} />}
        {(data.kind === "empty" || (data.kind === "ready" && data.value.length === 0)) && (
          <EmptyState title="لا يوجد فنيون" description="لا توجد نتائج مطابقة لفلتر التتبع." />
        )}

        {data.kind === "ready" && data.value.length > 0 && (
          <ul className="space-y-1.5">
            {data.value.map((item) => {
              const isSelected = item.technicianId === selectedTechnicianId;
              const hasCoords = hasValidCoordinates(item.lat, item.lng);
              const hasActiveTicket = Boolean(item.activeTicketId && item.activeTicketNumber);

              return (
                <li
                  key={item.technicianId}
                  className={`rounded-xl border transition-colors ${
                    isSelected
                      ? "border-teal-500 bg-teal-50/70 dark:bg-teal-950/30"
                      : "border-transparent hover:bg-muted/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTechnician(item.technicianId)}
                    aria-pressed={isSelected}
                    className="w-full p-3 text-start"
                    data-testid={`tracking-list-item-${item.technicianId}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar
                          photoUrl={item.photoUrl ?? null}
                          name={item.name}
                          size="sm"
                        />
                        <div>
                          <p className="text-xs font-bold text-foreground">{item.name}</p>
                          <p
                            className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground"
                            data-testid={`tracking-timestamp-${item.technicianId}`}
                          >
                            <Clock className="size-3" aria-hidden="true" />
                            <span>
                              {item.lastUpdatedAt
                                ? formatTicketDate(item.lastUpdatedAt)
                                : "لم يُسجّل تحديث"}
                            </span>
                          </p>
                        </div>
                      </div>
                      <TrackingConnectionBadge isOnline={item.isOnline} />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <TrackingAttendanceBadge isCheckedIn={item.isCheckedIn} />
                      {!hasCoords && <TrackingLocationUnavailableBadge />}
                    </div>
                  </button>

                  <div className="border-t border-border/60 px-3 py-2 text-[11px]">
                    {hasActiveTicket && item.activeTicketId && item.activeTicketNumber ? (
                      canViewTicket && onSelectTicket ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectTicket(item.activeTicketId!, item.activeTicketNumber!)
                          }
                          className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline dark:text-teal-400"
                          data-testid={`tracking-active-ticket-${item.technicianId}`}
                        >
                          <span>تذكرة نشطة:</span>
                          <span dir="ltr" className="font-mono font-semibold">
                            {item.activeTicketNumber}
                          </span>
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </button>
                      ) : (
                        <span
                          className="text-indigo-700 dark:text-indigo-300"
                          data-testid={`tracking-active-ticket-readonly-${item.technicianId}`}
                        >
                          تذكرة نشطة:{" "}
                          <span dir="ltr" className="font-mono font-semibold">
                            {item.activeTicketNumber}
                          </span>
                        </span>
                      )
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-muted-foreground"
                        data-testid={`tracking-no-ticket-${item.technicianId}`}
                      >
                        {!hasCoords && <MapPinOff className="size-3" aria-hidden="true" />}
                        <span>لا توجد تذكرة نشطة</span>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
