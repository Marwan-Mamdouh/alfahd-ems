"use client";

import { TicketsPreviewWorkspace } from "@/components/tickets";
import { RoleGuard } from "@/core/auth/guards";

export default function TicketsPreviewPage() {
  return (
    <RoleGuard permission="dashboard.view">
      <TicketsPreviewWorkspace />
    </RoleGuard>
  );
}
