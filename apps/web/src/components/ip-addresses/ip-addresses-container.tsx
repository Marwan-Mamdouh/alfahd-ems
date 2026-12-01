"use client";

import type { ComponentType } from "react";
import {
  IpAddressesPresenter,
  type IpAddressesPresenterProps,
} from "./ip-addresses-presenter";
import { useIpAddressesController } from "./use-ip-addresses-controller";

export interface IpAddressesContainerProps {
  /** Presenter component implementing the frozen `IpProps` contract. */
  Presenter?: ComponentType<IpAddressesPresenterProps>;
  /** Optional root `data-testid` override (e.g. preserving `ip-preview-page`). */
  pageTestId?: string;
}

export function IpAddressesContainer({
  Presenter = IpAddressesPresenter,
  pageTestId,
}: IpAddressesContainerProps) {
  const controller = useIpAddressesController();
  return <Presenter {...controller} pageTestId={pageTestId} />;
}
