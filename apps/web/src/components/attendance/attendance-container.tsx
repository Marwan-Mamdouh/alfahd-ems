"use client";

import type { ComponentType } from "react";
import type { AttendanceProps } from "@/phase2-handoff/interfaces";
import { AttendancePresenter } from "./attendance-presenter";
import { useAttendanceController } from "./use-attendance-controller";

export interface AttendanceContainerProps {
  /** Presenter component implementing the frozen `AttendanceProps` contract. */
  Presenter?: ComponentType<AttendanceProps>;
}

export function AttendanceContainer({
  Presenter = AttendancePresenter,
}: AttendanceContainerProps) {
  const controller = useAttendanceController();
  return <Presenter {...controller} />;
}
