// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WarehouseDeactivateDialog } from "../warehouse-deactivate-dialog";
import type { WarehouseRow } from "../types";

afterEach(cleanup);

describe("WarehouseDeactivateDialog Component (Criterion E & Accessibility)", () => {
  const mockWarehouse: WarehouseRow = {
    id: "wh-alex-1",
    name: "مستودع سموحة بالإسكندرية",
    address: "طريق 14 مايو، سموحة، الإسكندرية",
    latitude: 31.2156,
    longitude: 29.9553,
    geofenceRadiusMeters: 150,
    managerId: "mgr-1",
    isActive: true,
  };

  const secondWarehouse: WarehouseRow = {
    ...mockWarehouse,
    id: "wh-cairo-2",
    name: "مستودع مدينة نصر",
    isActive: false,
  };

  it("returns null when isOpen is false", () => {
    const { container } = render(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(container.innerHTML).toBe("");
  });

  it("uses deactivation terminology only (no hard-delete wording) and truthful status", () => {
    const { rerender } = render(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("deactivate-dialog-title");
    expect(dialog.getAttribute("aria-describedby")).toBe("deactivate-dialog-desc");
    expect(dialog.textContent).toContain("تعطيل المخزن: مستودع سموحة بالإسكندرية");
    expect(dialog.textContent).toContain("تأكيد التعطيل");
    expect(dialog.textContent).toContain("نشط");
    expect(dialog.textContent).toContain("تُحفظ كافة السجلات التاريخية السابقة دون حذف");
    expect(dialog.textContent).not.toContain("حذف المخزن");
    expect(dialog.textContent).not.toContain("حذف نهائي");

    rerender(
      <WarehouseDeactivateDialog
        warehouse={secondWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByRole("dialog").textContent).toContain("معطل");
  });

  it("focuses Cancel button on open and restores focus to opener button on close", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            فتح التعطيل
          </button>
          <WarehouseDeactivateDialog
            warehouse={mockWarehouse}
            isOpen={open}
            onClose={() => setOpen(false)}
            onConfirm={vi.fn()}
          />
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole("button", { name: "فتح التعطيل" });
    opener.focus();
    fireEvent.click(opener);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "إلغاء" }));
    });

    fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("handles Escape once when idle, ignores Escape while pending, and traps Tab focus", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={onClose}
        onConfirm={vi.fn()}
      />
    );

    const closeBtn = screen.getByRole("button", { name: "إغلاق نافذة التعطيل" });
    const cancelBtn = screen.getByRole("button", { name: "إلغاء" });
    const confirmBtn = screen.getByRole("button", { name: /تأكيد التعطيل/ });

    // Tab forward from last button wraps to first focusable (close button)
    confirmBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab backward from first focusable wraps to last button (confirm button)
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirmBtn);

    // Tab when focus is outside dialog moves focus inside
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);
    outsideBtn.remove();

    // Escape calls onClose exactly once (no duplicate window+element firing)
    cancelBtn.focus();
    fireEvent.keyDown(cancelBtn, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    // When pending, Escape does not call onClose and buttons are disabled
    rerender(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={onClose}
        onConfirm={vi.fn()}
        isPending={true}
      />
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: /جاري التعطيل/ }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });

  it("calls onConfirm and onClose on success, and keeps dialog open with alert on 409 rejection", async () => {
    const onClose = vi.fn();
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(new Error("لا يمكن تعطيل المخزن لوجود راوترات نشطة"))
      .mockResolvedValueOnce(undefined);

    const { rerender } = render(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    // 409 error keeps dialog open and renders alert
    fireEvent.click(screen.getByRole("button", { name: /تأكيد التعطيل/ }));
    await waitFor(() => {
      const alert = screen.getByTestId("deactivate-conflict-alert");
      expect(alert.getAttribute("role")).toBe("alert");
      expect(alert.textContent).toContain("لا يمكن تعطيل المخزن لوجود راوترات نشطة");
    });
    expect(onConfirm).toHaveBeenCalledWith("wh-alex-1");
    expect(onClose).not.toHaveBeenCalled();

    // Switching target warehouse clears stale localError
    rerender(
      <WarehouseDeactivateDialog
        warehouse={secondWarehouse}
        isOpen={true}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );
    expect(screen.queryByTestId("deactivate-conflict-alert")).toBeNull();

    // Confirming second warehouse succeeds and closes
    fireEvent.click(screen.getByRole("button", { name: /تأكيد التعطيل/ }));
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith("wh-cairo-2");
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("uses conflict heading only for conflict prop and generic heading for non-conflict errors", () => {
    const { rerender } = render(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        conflict="لا يمكن تعطيل المخزن لوجود عهدة نشطة"
      />
    );

    const conflictAlert = screen.getByTestId("deactivate-conflict-alert");
    expect(conflictAlert.textContent).toContain("تعذر إتمام التعطيل (تعارض في البيانات):");
    expect(conflictAlert.textContent).toContain("لا يمكن تعطيل المخزن لوجود عهدة نشطة");

    rerender(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        error="حدث خطأ غير متوقع في الخادم"
      />
    );

    const genericAlert = screen.getByTestId("deactivate-conflict-alert");
    expect(genericAlert.textContent).toContain("تعذر إتمام التعطيل:");
    expect(genericAlert.textContent).not.toContain("تعارض في البيانات");
    expect(genericAlert.textContent).toContain("حدث خطأ غير متوقع في الخادم");
  });
});
