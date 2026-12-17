"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Hammer,
  MessageSquareWarning,
  PlayCircle,
  UserCheck,
  Wifi,
  Wrench,
  XCircle,
} from "lucide-react";
import { TicketPriority, TicketStatus, TicketType } from "@alfahd/types";
import { StatusBadge, type StatusBadgeConfig } from "@/components/shared/status-badge";

export const TICKET_STATUS_CONFIG: Record<TicketStatus, StatusBadgeConfig> = {
  [TicketStatus.PENDING]: {
    label: "قيد الانتظار",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    icon: Clock,
  },
  [TicketStatus.ASSIGNED]: {
    label: "معيّنة لفني",
    className:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
    icon: UserCheck,
  },
  [TicketStatus.IN_PROGRESS]: {
    label: "قيد التنفيذ",
    className:
      "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300",
    icon: PlayCircle,
  },
  [TicketStatus.COMPLETED]: {
    label: "مكتملة",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  [TicketStatus.CANCELLED]: {
    label: "ملغاة",
    className:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
    icon: XCircle,
  },
};

export const TICKET_PRIORITY_CONFIG: Record<TicketPriority, StatusBadgeConfig> = {
  [TicketPriority.LOW]: {
    label: "منخفضة",
    className:
      "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    dotClassName: "bg-slate-400",
  },
  [TicketPriority.MEDIUM]: {
    label: "متوسطة",
    className:
      "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
    dotClassName: "bg-teal-500",
  },
  [TicketPriority.HIGH]: {
    label: "عالية",
    className:
      "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300",
    icon: AlertTriangle,
  },
  [TicketPriority.URGENT]: {
    label: "عاجلة",
    className:
      "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300",
    icon: Flame,
  },
};

export const TICKET_TYPE_CONFIG: Record<TicketType, StatusBadgeConfig> = {
  [TicketType.INSTALLATION]: {
    label: "تركيب جديد",
    className:
      "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
    icon: Wifi,
  },
  [TicketType.TECHNICAL_ISSUE]: {
    label: "عطل فني",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    icon: Wrench,
  },
  [TicketType.COMPLAINT]: {
    label: "شكوى عميل",
    className:
      "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300",
    icon: MessageSquareWarning,
  },
  [TicketType.MAINTENANCE]: {
    label: "صيانة",
    className:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
    icon: Hammer,
  },
};

export const ASSIGNABLE_TICKET_STATUSES: ReadonlySet<TicketStatus> = new Set([
  TicketStatus.PENDING,
  TicketStatus.ASSIGNED,
  TicketStatus.IN_PROGRESS,
]);

export function isTicketAssignable(status: TicketStatus): boolean {
  return ASSIGNABLE_TICKET_STATUSES.has(status);
}

export function ticketStatusLabel(status: TicketStatus): string {
  return TICKET_STATUS_CONFIG[status]?.label ?? status;
}

export function ticketPriorityLabel(priority: TicketPriority): string {
  return TICKET_PRIORITY_CONFIG[priority]?.label ?? priority;
}

export function ticketTypeLabel(type: TicketType): string {
  return TICKET_TYPE_CONFIG[type]?.label ?? type;
}

export function formatTicketDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function TicketStatusBadge({
  status,
  className,
}: {
  status: TicketStatus;
  className?: string;
}) {
  const config = TICKET_STATUS_CONFIG[status];
  if (!config) return null;
  return (
    <StatusBadge
      config={config}
      className={className}
      data-testid={`ticket-status-${status.toLowerCase()}`}
    />
  );
}

export function TicketPriorityBadge({
  priority,
  className,
}: {
  priority: TicketPriority;
  className?: string;
}) {
  const config = TICKET_PRIORITY_CONFIG[priority];
  if (!config) return null;
  return (
    <StatusBadge
      config={config}
      className={className}
      data-testid={`ticket-priority-${priority.toLowerCase()}`}
    />
  );
}

export function TicketTypeBadge({ type, className }: { type: TicketType; className?: string }) {
  const config = TICKET_TYPE_CONFIG[type];
  if (!config) return null;
  return (
    <StatusBadge
      config={config}
      className={className}
      data-testid={`ticket-type-${type.toLowerCase()}`}
    />
  );
}
