// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  LoadingState,
  ErrorState,
  EmptyState,
  ForbiddenState,
  SuccessState,
} from "../index";
import { RoleGuard } from "@/core/auth/guards";
import { Role } from "@alfahd/types";

let currentGuardRole: Role | undefined = Role.ADMIN;

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: (selector: (state: { user?: { role: Role } }) => unknown) =>
    selector({ user: currentGuardRole ? { role: currentGuardRole } : undefined }),
}));

describe("Shared UI States & RoleGuard Components (Issue #88 / F7)", () => {
  afterEach(() => {
    cleanup();
  });

  describe("LoadingState Component", () => {
    it("renders with accessible role='status' and default label", () => {
      render(<LoadingState />);
      const status = screen.getByRole("status");
      expect(status.getAttribute("aria-live")).toBe("polite");
      expect(status.getAttribute("dir")).toBe("rtl");
      expect(screen.getByText("جارٍ التحميل...")).toBeTruthy();
    });

    it("renders custom loading label when provided", () => {
      render(<LoadingState label="جاري جلب بيانات المخازن..." />);
      expect(screen.getByText("جاري جلب بيانات المخازن...")).toBeTruthy();
    });
  });

  describe("ErrorState Component", () => {
    it("renders with role='alert' and default error message", () => {
      render(<ErrorState />);
      const alert = screen.getByRole("alert");
      expect(alert.getAttribute("aria-live")).toBe("assertive");
      expect(screen.getByText("حدث خطأ غير متوقع")).toBeTruthy();
    });

    it("invokes onRetry when retry button is clicked", () => {
      const onRetry = vi.fn();
      render(<ErrorState message="تعذر الاتصال بالخادم" onRetry={onRetry} />);
      expect(screen.getByText("تعذر الاتصال بالخادم")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
      expect(onRetry).toHaveBeenCalledTimes(1);
    });
  });

  describe("EmptyState Component", () => {
    it("renders title, description, and interactive action", () => {
      const onAdd = vi.fn();
      render(
        <EmptyState
          title="لا توجد راوترات"
          description="لم يتم العثور على أي راوترات مطابقة للبحث."
          action={
            <button type="button" onClick={onAdd}>
              إضافة راوتر
            </button>
          }
        />
      );
      expect(screen.getByRole("status")).toBeTruthy();
      expect(screen.getByText("لا توجد راوترات")).toBeTruthy();
      expect(screen.getByText("لم يتم العثور على أي راوترات مطابقة للبحث.")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "إضافة راوتر" }));
      expect(onAdd).toHaveBeenCalledTimes(1);
    });
  });

  describe("ForbiddenState Component", () => {
    it("renders default accessible forbidden alert title and message", () => {
      render(<ForbiddenState />);
      const alert = screen.getByRole("alert");
      expect(alert.getAttribute("dir")).toBe("rtl");
      expect(screen.getByRole("heading", { name: "غير مصرح بالوصول" })).toBeTruthy();
      expect(screen.getByText("ليس لديك صلاحية لعرض هذه الصفحة. تواصل مع مدير النظام.")).toBeTruthy();
    });

    it("renders custom title, message, and action", () => {
      render(
        <ForbiddenState
          title="صلاحية خاصة مطلوبة"
          message="هذا الإجراء مقتصر على مدراء النظام فقط."
          action={<a href="/dashboard">العودة للرئيسية</a>}
        />
      );
      expect(screen.getByText("صلاحية خاصة مطلوبة")).toBeTruthy();
      expect(screen.getByText("هذا الإجراء مقتصر على مدراء النظام فقط.")).toBeTruthy();
      expect(screen.getByRole("link", { name: "العودة للرئيسية" })).toBeTruthy();
    });
  });

  describe("SuccessState Component", () => {
    it("renders title and message with accessible status role", () => {
      render(<SuccessState title="تم الحفظ بنجاح" message="تم تحديث بيانات الجهاز." />);
      expect(screen.getByRole("status")).toBeTruthy();
      expect(screen.getByText("تم الحفظ بنجاح")).toBeTruthy();
      expect(screen.getByText("تم تحديث بيانات الجهاز.")).toBeTruthy();
    });
  });

  describe("RoleGuard with Default ForbiddenState", () => {
    it("renders protected children when role possesses required permission", () => {
      currentGuardRole = Role.ADMIN;
      render(
        <RoleGuard permission="dashboard.view">
          <div data-testid="protected-content">محتوى محمي للوحة التحكم</div>
        </RoleGuard>
      );
      expect(screen.getByTestId("protected-content")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("renders default ForbiddenState when permission is denied or role is missing/unknown", () => {
      for (const deniedRole of [Role.TECHNICIAN, undefined, "UNKNOWN_ROLE" as Role]) {
        currentGuardRole = deniedRole;
        const { unmount } = render(
          <RoleGuard permission="employees.view">
            <div data-testid="protected-content">بيانات الموظفين</div>
          </RoleGuard>
        );
        expect(screen.queryByTestId("protected-content")).toBeNull();
        expect(screen.getByRole("alert")).toBeTruthy();
        expect(screen.getByRole("heading", { name: "غير مصرح بالوصول" })).toBeTruthy();
        expect(
          screen.getByText("ليس لديك صلاحية لعرض هذه الصفحة. تواصل مع مدير النظام.")
        ).toBeTruthy();
        unmount();
      }
    });

    it("denies CS and WAREHOUSE_STAFF direct access to IPv4 (ips.view)", () => {
      for (const deniedRole of [Role.CS, Role.WAREHOUSE_STAFF]) {
        currentGuardRole = deniedRole;
        const { unmount } = render(
          <RoleGuard permission="ips.view">
            <div>بيانات عناوين IP</div>
          </RoleGuard>
        );
        expect(screen.queryByText("بيانات عناوين IP")).toBeNull();
        expect(screen.getByRole("heading", { name: "غير مصرح بالوصول" })).toBeTruthy();
        unmount();
      }
    });

    it("denies WAREHOUSE_STAFF direct access to attendance (attendance.view)", () => {
      currentGuardRole = Role.WAREHOUSE_STAFF;
      render(
        <RoleGuard permission="attendance.view">
          <div>سجلات الحضور</div>
        </RoleGuard>
      );
      expect(screen.queryByText("سجلات الحضور")).toBeNull();
      expect(screen.getByRole("heading", { name: "غير مصرح بالوصول" })).toBeTruthy();
    });
  });
});
