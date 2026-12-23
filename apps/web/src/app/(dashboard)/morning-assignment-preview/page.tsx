"use client";

import { MorningAssignmentPreviewWorkspace } from "@/components/morning-assignment";
import { RoleGuard } from "@/core/auth/guards";

export default function MorningAssignmentPreviewPage() {
  return (
    <RoleGuard permission="dashboard.view">
      <MorningAssignmentPreviewWorkspace />
    </RoleGuard>
  );
}
