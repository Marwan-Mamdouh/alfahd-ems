"use client";

import { TrackingPreviewWorkspace } from "@/components/tracking";
import { RoleGuard } from "@/core/auth/guards";

export default function TrackingPreviewPage() {
  return (
    <RoleGuard permission="dashboard.view">
      <TrackingPreviewWorkspace />
    </RoleGuard>
  );
}
