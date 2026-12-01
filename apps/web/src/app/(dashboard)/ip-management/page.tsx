"use client";

import { RoleGuard } from "@/core/auth/guards";
import { IpAddressesContainer } from "@/components/ip-addresses/ip-addresses-container";
import { IpAddressesPresenter } from "@/components/ip-addresses/ip-addresses-presenter";

export default function IpManagementPage() {
  return (
    <RoleGuard permission="ips.view">
      <IpAddressesContainer Presenter={IpAddressesPresenter} />
    </RoleGuard>
  );
}
