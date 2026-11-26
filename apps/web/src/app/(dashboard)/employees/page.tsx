"use client";

import { RoleGuard } from "@/core/auth/guards";
import { EmployeesContainer } from "@/components/employees/employees-container";

export default function EmployeesPage() {
  return (
    <RoleGuard permission="employees.manage">
      <EmployeesContainer />
    </RoleGuard>
  );
}
