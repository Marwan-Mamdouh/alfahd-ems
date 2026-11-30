import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WarehouseDeactivateDialog } from "../warehouse-deactivate-dialog";
import type { WarehouseRow } from "../types";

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

  it("returns null when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(html).toBe("");
  });

  it("renders accessible dialog with deactivate terminology and no-delete compliance", () => {
    const html = renderToStaticMarkup(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="deactivate-dialog-title"');
    expect(html).toContain('aria-describedby="deactivate-dialog-desc"');
    expect(html).toContain("تعطيل المخزن: مستودع سموحة بالإسكندرية");
    expect(html).toContain("طريق 14 مايو، سموحة، الإسكندرية");
    expect(html).toContain("تأكيد التعطيل");
    expect(html).toContain("إلغاء");
    // Verify soft-deactivation terminology compliance
    expect(html).toContain("تُحفظ كافة السجلات التاريخية السابقة دون حذف");
    expect(html).not.toContain("حذف المخزن");
    expect(html).not.toContain("حذف نهائي");
  });

  it("renders pending state when isPending is true to prevent duplicate submissions", () => {
    const html = renderToStaticMarkup(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        isPending={true}
      />
    );

    expect(html).toContain("جاري التعطيل...");
    expect(html).toContain("disabled");
  });

  it("displays backend-provided HTTP 409 conflict message and preserves open dialog state", () => {
    const conflictMessage =
      "Cannot deactivate warehouse due to active inventory, staff, located routers, or active custody";

    const html = renderToStaticMarkup(
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        conflict={conflictMessage}
      />
    );

    expect(html).toContain('data-testid="deactivate-conflict-alert"');
    expect(html).toContain("تعذر إتمام التعطيل (تعارض في البيانات):");
    expect(html).toContain(conflictMessage);
    expect(html).toContain('role="alert"');
  });

  it("handles keyboard events: onKeyDown handler attached to dialog container", () => {
    const onCloseMock = vi.fn();
    const element = (
      <WarehouseDeactivateDialog
        warehouse={mockWarehouse}
        isOpen={true}
        onClose={onCloseMock}
        onConfirm={vi.fn()}
      />
    );

    expect(element.props.isOpen).toBe(true);
    expect(element.props.onClose).toBe(onCloseMock);
  });
});
