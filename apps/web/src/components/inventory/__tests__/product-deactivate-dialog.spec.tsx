// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductDeactivateDialog } from "../product-deactivate-dialog";
import type { InventoryItemRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("ProductDeactivateDialog & B7/#81 Deactivation UX", () => {
  const mockActiveItem: InventoryItemRow = {
    id: "item-1",
    name: "Fiber Router AX1800",
    sku: "RTR-AX1800",
    model: "AX1800-V2",
    category: "راوترات",
    description: "Gigabit Wi-Fi 6 Router",
    lowStockThreshold: 10,
    isSerialized: true,
    isActive: true,
  };

  it("renders nothing when closed and renders RTL accessible dialog without hard-delete when open", () => {
    const { container, rerender } = render(
      <ProductDeactivateDialog
        item={mockActiveItem}
        isOpen={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <ProductDeactivateDialog
        item={mockActiveItem}
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("dir")).toBe("rtl");
    expect(screen.getByText("تعطيل وأرشفة الصنف")).toBeTruthy();
    expect(screen.getByText(/سياسة الحفاظ على البيانات/)).toBeTruthy();
    expect(screen.queryByText(/حذف الصنف/)).toBeNull();
    expect(screen.queryByText(/حذف نهائي/)).toBeNull();
  });

  it("prevents duplicate confirm clicks, keeps dialog open on 409 conflict, and closes on success", async () => {
    let resolveConfirm!: () => void;
    let rejectConfirm!: (err: Error) => void;

    const onClose = vi.fn();
    const onConfirmFail = vi.fn(
      () =>
        new Promise<void>((_res, rej) => {
          rejectConfirm = rej;
        })
    );

    const { rerender } = render(
      <ProductDeactivateDialog
        item={mockActiveItem}
        isOpen={true}
        onClose={onClose}
        onConfirm={onConfirmFail}
      />
    );

    const confirmBtn = screen.getByRole("button", { name: "تأكيد التعطيل" }) as HTMLButtonElement;
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(onConfirmFail).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "جاري التعطيل..." }).hasAttribute("disabled")
    ).toBe(true);

    rejectConfirm(
      new Error("Cannot deactivate product due to active inventory or active router assets")
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(
      screen.getByText("Cannot deactivate product due to active inventory or active router assets")
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    // Success path closes dialog
    const onConfirmSuccess = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveConfirm = res;
        })
    );
    rerender(
      <ProductDeactivateDialog
        item={mockActiveItem}
        isOpen={true}
        onClose={onClose}
        onConfirm={onConfirmSuccess}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "تأكيد التعطيل" }));
    resolveConfirm();
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("closes on Escape key and Cancel button when not submitting", () => {
    const onClose = vi.fn();
    render(
      <ProductDeactivateDialog
        item={mockActiveItem}
        isOpen={true}
        onClose={onClose}
        onConfirm={vi.fn()}
      />
    );

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
