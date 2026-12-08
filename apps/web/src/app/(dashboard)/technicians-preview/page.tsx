"use client";

import { TechniciansPreviewWorkspace } from "@/components/technicians";
import { RoleGuard } from "@/core/auth/guards";

export default function TechniciansPreviewPage() {
  return (
    <RoleGuard permission="dashboard.view">
      <TechniciansPreviewWorkspace />
    </RoleGuard>
  );
}
