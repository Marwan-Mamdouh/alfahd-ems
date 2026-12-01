"use client";

import { RoleGuard } from "@/core/auth/guards";
import { AttendanceContainer } from "@/components/attendance/attendance-container";
import { AttendancePresenter } from "@/components/attendance/attendance-presenter";

export default function AttendancePage() {
  return (
    <RoleGuard permission="attendance.view">
      <AttendanceContainer Presenter={AttendancePresenter} />
    </RoleGuard>
  );
}
