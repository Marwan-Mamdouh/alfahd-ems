"use client";

import { RotateCcw, Search, X } from "lucide-react";
import { TicketPriority, TicketStatus, TicketType } from "@alfahd/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HistoricalPerson, TicketFilter } from "@/phase3-proposal/contracts";
import { ticketPriorityLabel, ticketStatusLabel, ticketTypeLabel } from "./ticket-badges";

export interface TicketFiltersProps {
  filter: TicketFilter;
  technicians?: readonly HistoricalPerson[];
  customers?: readonly HistoricalPerson[];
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

export function isTicketDateRangeInvalid(from?: string, to?: string): boolean {
  return Boolean(from && to && from > to);
}

export function TicketFilters({
  filter,
  technicians = [],
  customers = [],
  onFilterChange,
  onReset,
}: TicketFiltersProps) {
  const invalidDateRange = isTicketDateRangeInvalid(filter.from, filter.to);
  const hasCustomerInOptions =
    Boolean(filter.customerId) && customers.some((customer) => customer.id === filter.customerId);

  const hasActiveFilters = Boolean(
    filter.search ||
    filter.status ||
    filter.type ||
    filter.priority ||
    filter.assignedTechnicianId ||
    filter.customerId ||
    filter.from ||
    filter.to
  );

  const updateField = <K extends keyof TicketFilter>(field: K, value: TicketFilter[K]) => {
    const next: TicketFilter = { ...filter };
    if (value) {
      next[field] = value;
    } else {
      delete next[field];
    }
    onFilterChange(next);
  };

  return (
    <div
      dir="rtl"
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
            onChange={(e) => updateField("search", e.target.value || undefined)}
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
            updateField("status", (e.target.value || undefined) as TicketStatus | undefined)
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
            updateField("type", (e.target.value || undefined) as TicketType | undefined)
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
            updateField("priority", (e.target.value || undefined) as TicketPriority | undefined)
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
          onChange={(e) => updateField("assignedTechnicianId", e.target.value || undefined)}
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
        {customers.length > 0 && (
          <div className="space-y-1">
            <label htmlFor="ticket-filter-customer" className="block text-xs text-muted-foreground">
              العميل
            </label>
            <select
              id="ticket-filter-customer"
              aria-label="تصفية حسب العميل"
              value={filter.customerId ?? ""}
              onChange={(e) => updateField("customerId", e.target.value || undefined)}
              className={`${SELECT_CLASS} w-full`}
              data-testid="ticket-filter-customer"
            >
              <option value="">كل العملاء</option>
              {filter.customerId && !hasCustomerInOptions && (
                <option value={filter.customerId}>العميل المحدد ({filter.customerId})</option>
              )}
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name ?? "اسم غير متاح"}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="ticket-filter-from" className="block text-xs text-muted-foreground">
            من تاريخ
          </label>
          <Input
            id="ticket-filter-from"
            type="date"
            value={filter.from ?? ""}
            aria-invalid={invalidDateRange}
            onChange={(e) => updateField("from", e.target.value || undefined)}
            className="h-10 rounded-xl px-3 text-xs"
            data-testid="ticket-filter-from"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="ticket-filter-to" className="block text-xs text-muted-foreground">
            إلى تاريخ
          </label>
          <Input
            id="ticket-filter-to"
            type="date"
            value={filter.to ?? ""}
            aria-invalid={invalidDateRange}
            onChange={(e) => updateField("to", e.target.value || undefined)}
            className="h-10 rounded-xl px-3 text-xs"
            data-testid="ticket-filter-to"
          />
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

      {customers.length === 0 && filter.customerId && (
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200"
            data-testid="ticket-filter-customer-chip"
          >
            <span>تصفية العميل:</span>
            <span dir="ltr" className="font-mono">
              {filter.customerId}
            </span>
            <button
              type="button"
              onClick={() => updateField("customerId", undefined)}
              aria-label="إزالة تصفية العميل"
              className="rounded-full p-0.5 hover:bg-teal-200/60 dark:hover:bg-teal-900"
              data-testid="ticket-filter-customer-clear"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        </div>
      )}

      {invalidDateRange && (
        <p
          role="alert"
          className="text-xs font-medium text-destructive"
          data-testid="ticket-filter-date-error"
        >
          تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية.
        </p>
      )}
    </div>
  );
}
