import type { Department, UserStatus } from "@alfahd/types";

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: "نشط",
  ON_LEAVE: "في إجازة",
  INACTIVE: "غير نشط",
};

export function statusLabel(status: UserStatus | undefined | null): string {
  if (!status) return "—";
  return USER_STATUS_LABELS[status] ?? "—";
}

export const DEPARTMENT_LABELS: Record<Department, string> = {
  WAREHOUSE: "المخازن",
  TECHNICAL: "الفنيون",
  CUSTOMER_SERVICE: "خدمة العملاء",
  MANAGEMENT: "الإدارة",
};

export function departmentLabel(department: Department | undefined | null): string {
  if (!department) return "—";
  return DEPARTMENT_LABELS[department] ?? "—";
}
