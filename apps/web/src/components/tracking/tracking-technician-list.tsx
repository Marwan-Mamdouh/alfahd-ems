"use client";

import { Clock, MapPinOff, Search } from "lucide-react";
import { EmployeeAvatar } from "@/components/employees/employee-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import { Input } from "@/components/ui/input";
import type {
  LiveTechnicianMarker,
  Remote,
  TrackingAvailabilityState,
  TrackingFilter,
} from "@/phase3-proposal/contracts";
import { TrackingStatusBadge } from "./tracking-status-badge";

export interface TrackingTechnicianListProps {
  data: Remote<readonly LiveTechnicianMarker[]>;
  filter: TrackingFilter;
  selectedTechnicianId: string | null;
  onFilterChange: (next: TrackingFilter) => void;
  onSelectTechnician: (technicianId: string) => void;
}

export function TrackingTechnicianList({
  data,
  filter,
  selectedTechnicianId,
  onFilterChange,
  onSelectTechnician,
}: TrackingTechnicianListProps) {
  return (
    <div
      className="flex flex-col rounded-2xl border border-border bg-card shadow-xs"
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
            onChange={(e) => onFilterChange({ ...filter, search: e.target.value || undefined })}
            placeholder="بحث باسم الفني..."
            aria-label="بحث في قائمة التتبع"
            className="h-9 rounded-xl pe-3 ps-9 text-xs"
            data-testid="tracking-search-input"
          />
        </div>

        <select
          aria-label="تصفية حسب حالة الاتصال"
          value={filter.availability ?? "ALL"}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              availability: e.target.value as TrackingAvailabilityState | "ALL",
            })
          }
          className="h-9 w-full rounded-xl border border-input bg-background px-2.5 text-xs font-medium"
          data-testid="tracking-availability-filter"
        >
          <option value="ALL">كل الحالات</option>
          <option value="ONLINE">متصل الآن</option>
          <option value="OFFLINE">غير متصل</option>
          <option value="LOCATION_UNAVAILABLE">الموقع غير متاح</option>
        </select>
      </div>

      <div className="max-h-[380px] overflow-y-auto p-2">
        {data.kind === "loading" && <LoadingState label="جارٍ تحميل قائمة الفنيين..." />}
        {data.kind === "error" && <ErrorState message={data.message} onRetry={data.retry} />}
        {(data.kind === "empty" || (data.kind === "ready" && data.value.length === 0)) && (
          <EmptyState title="لا يوجد فنيون" description="لا توجد نتائج مطابقة لفلتر التتبع." />
        )}

        {data.kind === "ready" && data.value.length > 0 && (
          <ul className="space-y-1.5">
            {data.value.map((item) => {
              const isSelected = item.technicianId === selectedTechnicianId;
              return (
                <li key={item.technicianId}>
                  <button
                    type="button"
                    onClick={() => onSelectTechnician(item.technicianId)}
                    aria-pressed={isSelected}
                    className={`w-full rounded-xl border p-3 text-start transition-colors ${
                      isSelected
                        ? "border-teal-500 bg-teal-50/70 dark:bg-teal-950/30"
                        : "border-transparent hover:bg-muted/50"
                    }`}
                    data-testid={`tracking-list-item-${item.technicianId}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar photoUrl={item.photoUrl} name={item.name} size="sm" />
                        <div>
                          <p className="text-xs font-bold text-foreground">{item.name}</p>
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Clock className="size-3" aria-hidden="true" />
                            <span>{formatTicketDate(item.lastUpdatedAt)}</span>
                          </p>
                        </div>
                      </div>
                      <TrackingStatusBadge availability={item.availability} />
                    </div>

                    {item.availability === "LOCATION_UNAVAILABLE" && (
                      <p className="mt-2 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                        <MapPinOff className="size-3" aria-hidden="true" />
                        <span>الموقع غير متاح</span>
                      </p>
                    )}

                    {item.activeTicket && (
                      <p className="mt-2 text-[11px] text-indigo-700 dark:text-indigo-300">
                        تذكرة نشطة:{" "}
                        <span dir="ltr" className="font-mono font-semibold">
                          {item.activeTicket.ticketNumber}
                        </span>
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
