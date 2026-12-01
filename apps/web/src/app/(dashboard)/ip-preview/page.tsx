"use client";

import { RoleGuard } from "@/core/auth/guards";
import { IpAddressesContainer } from "@/components/ip-addresses/ip-addresses-container";
import { IpAddressesPresenter } from "@/components/ip-addresses/ip-addresses-presenter";

export function IpPreviewContent() {
  return (
    <IpAddressesContainer
      Presenter={IpAddressesPresenter}
      pageTestId="ip-preview-page"
    />
  );
}

export default function IpPreviewPage() {
  return (
    <RoleGuard permission="ips.view">
      <IpPreviewContent />
    </RoleGuard>
  );
}
