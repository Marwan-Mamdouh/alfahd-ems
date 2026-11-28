import type { UserStatus } from "@alfahd/types";
import { statusLabel } from "@/core/auth/employee-labels";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<UserStatus, { badgeClass: string; dotClass: string }> = {
  ACTIVE: {
    badgeClass:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-300",
    dotClass: "bg-teal-600",
  },
  ON_LEAVE: {
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  INACTIVE: {
    badgeClass:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
    dotClass: "bg-red-500",
  },
};

interface EmployeeStatusBadgeProps {
  status: UserStatus;
}

export function EmployeeStatusBadge({ status }: EmployeeStatusBadgeProps) {
  const style = STATUS_STYLE[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold",
        style.badgeClass
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dotClass)} />
      {statusLabel(status)}
    </span>
  );
}
