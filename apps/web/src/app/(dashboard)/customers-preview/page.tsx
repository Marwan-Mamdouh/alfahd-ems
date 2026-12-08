"use client";

import { CustomersPreviewWorkspace } from "@/components/customers";
import { RoleGuard } from "@/core/auth/guards";

export default function CustomersPreviewPage() {
  return (
    <RoleGuard permission="dashboard.view">
      <CustomersPreviewWorkspace />
    </RoleGuard>
  );
}
