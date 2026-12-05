// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InventoryItemForm } from "../inventory-item-form";
import type { ProductRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("InventoryItemForm Component (Interactive Validation, Submission & RTL)", () => {
  const mockProduct: ProductRow = {
    id: "prod-1",
    name: "كابل فايبر أحادي النمط",
    sku: "FBR-SM-100",
    model: "SM-100M",
    category: "كابلات وأسلاك",
    description: "لفة كابل فايبر 100 متر عالية الجودة",
    lowStockThreshold: 15,
    isSerialized: false,
    isActive: true,
  };

  it("validates required fields and negative threshold client-side", () => {
    const onSubmit = vi.fn();
    const { container } = render(<InventoryItemForm onSubmit={onSubmit} />);

    expect((container.querySelector("form") as HTMLFormElement).getAttribute("dir")).toBe("rtl");

    fireEvent.change(screen.getByLabelText("حد انخفاض المخزون (تنبيه إعادة الطلب) *"), {
      target: { value: "-3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "إضافة الصنف" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("اسم الصنف مطلوب.")).toBeTruthy();
    expect(screen.getByText("رمز الصنف (SKU) مطلوب.")).toBeTruthy();
    expect(screen.getByText("موديل الصنف مطلوب.")).toBeTruthy();
    expect(screen.getByText("تصنيف الصنف مطلوب.")).toBeTruthy();
    expect(
      screen.getByText("حد انخفاض المخزون يجب أن يكون رقمًا صحيحًا غير سالب.")
    ).toBeTruthy();
  });

  it("uppercases SKU, trims values, and submits cleaned payload", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<InventoryItemForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText("اسم الصنف *"), {
      target: { value: "  راوتر جديد  " },
    });
    fireEvent.change(screen.getByLabelText("رمز الصنف (SKU) *"), {
      target: { value: "  rtr-ax1800  " },
    });
    fireEvent.change(screen.getByLabelText("الموديل / الطراز *"), {
      target: { value: "  AX1800  " },
    });
    fireEvent.change(screen.getByLabelText("التصنيف *"), {
      target: { value: "  راوترات  " },
    });
    fireEvent.change(screen.getByLabelText("حد انخفاض المخزون (تنبيه إعادة الطلب) *"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("الوصف والملاحظات (اختياري)"), {
      target: { value: "  وصف مختصر  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "إضافة الصنف" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    expect(onSubmit).toHaveBeenCalledWith({
      name: "راوتر جديد",
      sku: "RTR-AX1800",
      model: "AX1800",
      category: "راوترات",
      description: "وصف مختصر",
      lowStockThreshold: "0",
    });
  });

  it("prevents duplicate submission while pending and preserves input after server failure", async () => {
    let rejectSubmit!: (err: Error) => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((_res, rej) => {
          rejectSubmit = rej;
        })
    );

    render(<InventoryItemForm item={mockProduct} onSubmit={onSubmit} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("رمز الصنف (SKU) *"), {
      target: { value: "fbr-sm-200" },
    });

    const submitBtn = screen.getByRole("button", { name: "حفظ التعديلات" }) as HTMLButtonElement;
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "جاري الحفظ..." }).hasAttribute("disabled")).toBe(
      true
    );

    rejectSubmit(new Error("رمز الصنف (SKU) مسجل مسبقًا لصنف آخر"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });

    expect(screen.getByText("رمز الصنف (SKU) مسجل مسبقًا لصنف آخر")).toBeTruthy();
    expect((screen.getByLabelText("رمز الصنف (SKU) *") as HTMLInputElement).value).toBe(
      "FBR-SM-200"
    );
    expect((screen.getByLabelText("اسم الصنف *") as HTMLInputElement).value).toBe(
      "كابل فايبر أحادي النمط"
    );
  });
});
