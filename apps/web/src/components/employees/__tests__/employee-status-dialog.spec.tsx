// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeeStatusDialog } from "../employee-status-dialog";
import type { EmployeeRow } from "../types";

const baseEmployee: EmployeeRow = {
  id: "emp-1",
  name: "محمود سعيد",
  email: "mahmoud@alfahd.local",
  role: Role.WAREHOUSE_STAFF,
  department: "WAREHOUSE",
  phone: "01000000000",
  nationalId: null,
  hireDate: null,
  status: "ACTIVE",
  assignedWarehouseId: "wh-1",
  warehouseName: "المخزن الرئيسي",
  photoUrl: null,
  createdAt: "2025-01-01T00:00:00Z",
};

describe("EmployeeStatusDialog", () => {
  afterEach(() => {
    cleanup();
  });

  it("allows reaching empty and short reason validation errors on submit", () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <EmployeeStatusDialog
        employee={baseEmployee}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    const submitBtn = screen.getByRole("button", { name: /تأكيد التغيير/ });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(submitBtn);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/سبب تغيير الحالة إلزامي/)).toBeDefined();

    fireEvent.change(screen.getByLabelText(/سبب تغيير الحالة/), {
      target: { value: "ab" },
    });
    fireEvent.click(submitBtn);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/3 أحرف على الأقل/)).toBeDefined();
  });

  it("displays INACTIVE session revocation warning", () => {
    render(
      <EmployeeStatusDialog
        employee={baseEmployee}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/الحالة الجديدة/), {
      target: { value: "INACTIVE" },
    });

    expect(screen.getByText(/إنهاء الجلسات النشطة/)).toBeDefined();
    expect(screen.getByText(/Refresh Tokens/)).toBeDefined();
  });

  it("supports Escape close when idle, blocks Escape while submitting, and traps focus", async () => {
    const onClose = vi.fn();
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );

    render(
      <div>
        <button type="button">خارج الحوار</button>
        <EmployeeStatusDialog
          employee={baseEmployee}
          isOpen={true}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      </div>
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const closeBtn = screen.getByRole("button", { name: "إغلاق" });
    const submitBtn = screen.getByRole("button", { name: /تأكيد التغيير/ });

    submitBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    closeBtn.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(submitBtn);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/سبب تغيير الحالة/), {
      target: { value: "إجازة سنوية" },
    });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      status: "ON_LEAVE",
      reason: "إجازة سنوية",
    });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    resolveSubmit();
    await waitFor(() => {
      expect((screen.getByRole("button", { name: "إلغاء" }) as HTMLButtonElement).disabled).toBe(
        false
      );
    });
  });

  it("preserves reason and status when onSubmit rejects", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("فشل تحديث الحالة"));

    render(
      <EmployeeStatusDialog
        employee={baseEmployee}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText(/الحالة الجديدة/), {
      target: { value: "INACTIVE" },
    });
    fireEvent.change(screen.getByLabelText(/سبب تغيير الحالة/), {
      target: { value: "استقالة رسمية" },
    });

    fireEvent.click(screen.getByRole("button", { name: /تأكيد التغيير/ }));

    await waitFor(() => {
      expect(screen.getByText("فشل تحديث الحالة")).toBeDefined();
    });

    expect((screen.getByLabelText(/الحالة الجديدة/) as HTMLSelectElement).value).toBe("INACTIVE");
    expect((screen.getByLabelText(/سبب تغيير الحالة/) as HTMLTextAreaElement).value).toBe(
      "استقالة رسمية"
    );
  });

  it("wires aria-invalid and aria-describedby separately for status and server reason errors", () => {
    const { rerender } = render(
      <EmployeeStatusDialog
        employee={baseEmployee}
        isOpen={true}
        initialNewStatus="ACTIVE"
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /تأكيد التغيير/ }));

    const statusSelect = screen.getByLabelText(/الحالة الجديدة/);
    const reasonTextarea = screen.getByLabelText(/سبب تغيير الحالة/);
    expect(statusSelect.getAttribute("aria-invalid")).toBe("true");
    expect(statusSelect.getAttribute("aria-describedby")).toBe("new-status-select-error");
    expect(reasonTextarea.getAttribute("aria-invalid")).toBe("false");

    rerender(
      <EmployeeStatusDialog
        employee={baseEmployee}
        isOpen={true}
        mutation={{
          pending: false,
          error: null,
          fieldErrors: { reason: "السبب مرفوض من الخادم" },
          conflict: null,
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const updatedReason = screen.getByLabelText(/سبب تغيير الحالة/);
    expect(updatedReason.getAttribute("aria-invalid")).toBe("true");
    expect(updatedReason.getAttribute("aria-describedby")).toBe("status-reason-error");
    expect(screen.getByText("السبب مرفوض من الخادم").id).toBe("status-reason-error");
  });
});
