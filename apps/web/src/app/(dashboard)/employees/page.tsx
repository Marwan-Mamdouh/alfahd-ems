"use client";

import { RoleGuard } from "@/core/auth/guards";
import { EmployeesContainer } from "@/components/employees/employees-container";
import { EmployeesPresenter } from "@/components/employees/employees-presenter";

export default function EmployeesPage() {
  return (
    <RoleGuard permission="employees.manage">
      <EmployeesContainer Presenter={EmployeesPresenter} />
    </RoleGuard>
  );
}
