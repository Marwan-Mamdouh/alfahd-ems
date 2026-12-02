// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterTransitionDialog } from "../router-transition-dialog";
import type { RouterRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("RouterTransitionDialog Component (Legal Transitions, Terminal States & Keyboard)", () => {
  const mockRouter: RouterRow = {
    id: "router-1",
    serialNumber: "TPL-2026-00001",
    productId: "prod-1",
    productName: "TP-Link Archer C6",
    status: "RETURNED",
    physicalCondition: "SERVICEABLE",
    warehouseId: "wh-1",
    warehouseName: "Main Depot",
    externalLocation: null,
    currentHolderType: "WAREHOUSE",
    currentHolderId: "wh-1",
    notes: null,
    createdAt: "2026-01-01T00:00:00Z",
  };

  const mockWarehouses = [
    { id: "wh-1", name: "Main Depot" },
    { id: "wh-2", name: "Alex Depot" },
  ];

  it("enforces required reason and submits legal transition with targetWarehouseId", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <RouterTransitionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("dir")).toBe("rtl");

    fireEvent.change(screen.getByLabelText("الحالة الجديدة المستهدفة *"), {
      target: { value: "AVAILABLE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد تغيير الحالة" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByText("سبب الانتقال مطلوب لتوثيق السجل الرقابي.")
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("المخزن المستلم للراوتر *"), {
      target: { value: "wh-2" },
    });
    fireEvent.change(screen.getByLabelText("سبب الانتقال التشغيلي (مطلوب للتدقيق الرقابي) *"), {
      target: { value: "فحص وإعادة للمخزن" },
    });

    fireEvent.click(screen.getByRole("button", { name: "تأكيد تغيير الحالة" }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        status: "AVAILABLE",
        reason: "فحص وإعادة للمخزن",
        targetWarehouseId: "wh-2",
        notes: undefined,
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("blocks terminal states (LOST / DECOMMISSIONED), gates customer installation, and supports Escape key", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <RouterTransitionDialog
        router={{ ...mockRouter, status: "LOST" }}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("حالة نهائية غير قابلة للتغيير")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تأكيد تغيير الحالة" })).toBeNull();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <RouterTransitionDialog
        router={{
          ...mockRouter,
          status: "ASSIGNED_TO_TECHNICIAN",
          warehouseId: null,
          warehouseName: null,
          currentHolderType: "TECHNICIAN",
          currentHolderId: "tech-1",
        }}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={vi.fn()}
      />
    );

    const customerOption = screen.getByRole("option", {
      name: /مركب لدى عميل/,
    }) as HTMLOptionElement;
    expect(customerOption.disabled).toBe(true);
    expect(customerOption.textContent).toContain("مؤجل لمرحلة M3a - التذاكر");
  });

  it("preserves input on failure/conflict, prevents duplicate submit, and resets state on reopen", async () => {
    let rejectSubmit!: (err: Error) => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((_res, rej) => {
          rejectSubmit = rej;
        })
    );
    const onClose = vi.fn();

    const { rerender } = render(
      <RouterTransitionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText("الحالة الجديدة المستهدفة *"), {
      target: { value: "DAMAGED" },
    });
    fireEvent.change(screen.getByLabelText("سبب الانتقال التشغيلي (مطلوب للتدقيق الرقابي) *"), {
      target: { value: "تلف منفذ الشبكة" },
    });

    const submitBtn = screen.getByRole("button", { name: "تأكيد تغيير الحالة" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "جاري الحفظ..." }).hasAttribute("disabled")).toBe(true);

    rejectSubmit(new Error("تعارض: تم تحديث حالة الراوتر من مستخدم آخر"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("تعارض: تم تحديث حالة الراوتر من مستخدم آخر")).toBeTruthy();
    expect(
      (
        screen.getByLabelText(
          "سبب الانتقال التشغيلي (مطلوب للتدقيق الرقابي) *"
        ) as HTMLTextAreaElement
      ).value
    ).toBe("تلف منفذ الشبكة");

    rerender(
      <RouterTransitionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
        conflict="تعارض متزامن (409)"
      />
    );
    expect(screen.getByText("تعارض متزامن (409)")).toBeTruthy();

    rerender(
      <RouterTransitionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={false}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );
    rerender(
      <RouterTransitionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    expect(
      (
        screen.getByLabelText(
          "سبب الانتقال التشغيلي (مطلوب للتدقيق الرقابي) *"
        ) as HTMLTextAreaElement
      ).value
    ).toBe("");
    expect((screen.getByLabelText("الحالة الجديدة المستهدفة *") as HTMLSelectElement).value).toBe(
      ""
    );
  });
});
