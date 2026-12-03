"use client";

import { RoleGuard } from "@/core/auth/guards";
import { WarehousesContainer } from "@/components/warehouses/warehouses-container";

export default function WarehousesPage() {
  return (
    <RoleGuard permission="warehouses.read">
      <WarehousesContainer />
    </RoleGuard>
  );
}
