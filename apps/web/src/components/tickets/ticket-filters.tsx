"use client";

import { RotateCcw, Search } from "lucide-react";
import { TicketPriority, TicketStatus, TicketType } from "@alfahd/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HistoricalPerson, TicketFilter } from "@/phase3-proposal/contracts";
import { ticketPriorityLabel, ticketStatusLabel, ticketTypeLabel } from "./ticket-badges";

export interface TicketFiltersProps {
  filter: TicketFilter;
  technicians?: readonly HistoricalPerson[];
  onFilterChange: (next: TicketFilter) => void;
  onReset?: () => void;
}

const SELECT_CLASS =
  "h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground outline-none transition-colors focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15";

const STATUS_VALUES: readonly TicketStatus[] = [
  TicketStatus.PENDING,
  TicketStatus.ASSIGNED,
  TicketStatus.IN_PROGRESS,
  TicketStatus.COMPLETED,
  TicketStatus.CANCELLED,
];

const TYPE_VALUES: readonly TicketType[] = [
  TicketType.INSTALLATION,
  TicketType.TECHNICAL_ISSUE,
  TicketType.COMPLAINT,
  TicketType.MAINTENANCE,
];

const PRIORITY_VALUES: readonly TicketPriority[] = [
  TicketPriority.URGENT,
  TicketPriority.HIGH,
  TicketPriority.MEDIUM,
  TicketPriority.LOW,
];

export function TicketFilters({
  filter,
  technicians = [],
  onFilterChange,
  onReset,
}: TicketFiltersProps) {
  const hasActiveFilters = Boolean(
    filter.search ||
    filter.status ||
    filter.type ||
    filter.priority ||
    filter.assignedTechnicianId ||
    filter.from ||
    filter.to
  );

  return (
    <div
      className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-3"
      data-testid="ticket-filters"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search
            className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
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
            placeholder="بحث برقم التذكرة، اسم العميل، الهاتف، أو الوصف..."
            aria-label="بحث في التذاكر"
            className="h-10 rounded-xl pe-4 ps-10 text-xs"
            data-testid="ticket-search-input"
          />
        </div>

        <select
          aria-label="تصفية حسب الحالة"
          value={filter.status ?? ""}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              status: (e.target.value || undefined) as TicketStatus | undefined,
            })
          }
          className={SELECT_CLASS}
          data-testid="ticket-filter-status"
        >
          <option value="">كل الحالات</option>
          {STATUS_VALUES.map((status) => (
            <option key={status} value={status}>
              {ticketStatusLabel(status)}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب النوع"
          value={filter.type ?? ""}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              type: (e.target.value || undefined) as TicketType | undefined,
            })
          }
          className={SELECT_CLASS}
          data-testid="ticket-filter-type"
        >
          <option value="">كل الأنواع</option>
          {TYPE_VALUES.map((type) => (
            <option key={type} value={type}>
              {ticketTypeLabel(type)}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب الأولوية"
          value={filter.priority ?? ""}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              priority: (e.target.value || undefined) as TicketPriority | undefined,
            })
          }
          className={SELECT_CLASS}
          data-testid="ticket-filter-priority"
        >
          <option value="">كل الأولويات</option>
          {PRIORITY_VALUES.map((priority) => (
            <option key={priority} value={priority}>
              {ticketPriorityLabel(priority)}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب الفني"
          value={filter.assignedTechnicianId ?? ""}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              assignedTechnicianId: e.target.value || undefined,
            })
          }
          className={SELECT_CLASS}
          data-testid="ticket-filter-technician"
        >
          <option value="">كل الفنيين</option>
          {technicians.map((tech) => (
            <option key={tech.id} value={tech.id}>
              {tech.name ?? "اسم غير متاح"}
            </option>
          ))}
        </select>
      </div>

      {hasActiveFilters && (
        <div className="flex items-center justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => (onReset ? onReset() : onFilterChange({}))}
            className="text-xs text-muted-foreground hover:text-foreground"
            data-testid="ticket-filters-reset"
          >
            <RotateCcw className="me-1.5 size-3.5" aria-hidden="true" />
            مسح الفلاتر
          </Button>
        </div>
      )}
    </div>
  );
}
