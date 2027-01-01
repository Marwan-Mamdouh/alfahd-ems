// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterForm } from "../router-form";

afterEach(() => {
  cleanup();
});

describe("RouterForm Component (Interactive Onboarding & Guardrails)", () => {
  const mockProducts = [
    { id: "prod-1", name: "TP-Link Archer AX10", sku: "TPL-AX10", isSerialized: true },
    { id: "prod-2", name: "ZTE F670L GPON", sku: "ZTE-F670L", isSerialized: true },
  ];

  const mockWarehouses = [
    { id: "wh-1", name: "المخزن الرئيسي" },
    { id: "wh-2", name: "مخزن الإسكندرية" },
  ];

  it("validates required fields and uppercases serialNumber on submit", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <RouterForm products={mockProducts} warehouses={mockWarehouses} onSubmit={onSubmit} />
    );

    expect((container.querySelector("form") as HTMLFormElement).getAttribute("dir")).toBe("rtl");

    fireEvent.click(screen.getByRole("button", { name: "تسجيل الراوتر" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("الرقم التسلسلي (Serial Number) مطلوب.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("الرقم التسلسلي (Serial Number) *"), {
      target: { value: "  sn-test-009  " },
    });
    fireEvent.change(screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *"), {
      target: { value: "prod-1" },
    });
    fireEvent.change(screen.getByLabelText("المخزن المستلم *"), {
      target: { value: "wh-1" },
    });

    fireEvent.click(screen.getByRole("button", { name: "تسجيل الراوتر" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        serialNumber: "SN-TEST-009",
        productId: "prod-1",
        warehouseId: "wh-1",
        physicalCondition: "SERVICEABLE",
        isNewReceipt: true,
      })
    );
  });

  it("toggles between NEW_RECEIPT and EXISTING_STOCK modes and flags DAMAGED deduction", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RouterForm products={mockProducts} warehouses={mockWarehouses} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: /تسجيل من رصيد المخزن الحالي/ }));
    expect(
      screen.getByText("حجز جهاز من الرصيد المسجل مسبقًا (+0 تغيير) مع فحص سعة المخزن المتاحة.")
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("الحالة الفيزيائية الابتدائية *"), {
      target: { value: "DAMAGED" },
    });
    expect(
      screen.getByText(/تسجيل جهاز تالف من الرصيد الحالي سيقوم بخصم 1 من رصيد المخزن/)
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("الرقم التسلسلي (Serial Number) *"), {
      target: { value: "sn-dmg-01" },
    });
    fireEvent.change(screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *"), {
      target: { value: "prod-2" },
    });
    fireEvent.change(screen.getByLabelText("المخزن المستلم *"), {
      target: { value: "wh-2" },
    });

    fireEvent.click(screen.getByRole("button", { name: "تسجيل الراوتر" }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          isNewReceipt: false,
          physicalCondition: "DAMAGED",
        })
      );
    });
  });

  it("preserves inputs on server conflict and prevents duplicate submit", async () => {
    let rejectSubmit!: (err: Error) => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((_res, rej) => {
          rejectSubmit = rej;
        })
    );

    render(<RouterForm products={mockProducts} warehouses={mockWarehouses} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText("الرقم التسلسلي (Serial Number) *"), {
      target: { value: "SN-DUP-409" },
    });
    fireEvent.change(screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *"), {
      target: { value: "prod-1" },
    });
    fireEvent.change(screen.getByLabelText("المخزن المستلم *"), {
      target: { value: "wh-1" },
    });

    const submitBtn = screen.getByRole("button", { name: "تسجيل الراوتر" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "جاري التسجيل..." }).hasAttribute("disabled")).toBe(
      true
    );

    rejectSubmit(new Error("الرقم التسلسلي مسجل مسبقاً في النظام (Conflict 409)"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("الرقم التسلسلي مسجل مسبقاً في النظام (Conflict 409)")).toBeTruthy();
    expect(
      (screen.getByLabelText("الرقم التسلسلي (Serial Number) *") as HTMLInputElement).value
    ).toBe("SN-DUP-409");
  });

  it("renders conflict prop alert while preserving user inputs", () => {
    render(
      <RouterForm
        products={mockProducts}
        warehouses={mockWarehouses}
        onSubmit={vi.fn()}
        initialValues={{ serialNumber: "SN-CONFLICT-1" }}
        conflict="تعارض في رصيد المخزن (409)"
      />
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("تعارض في رصيد المخزن (409)")).toBeTruthy();
    expect(
      (screen.getByLabelText("الرقم التسلسلي (Serial Number) *") as HTMLInputElement).value
    ).toBe("SN-CONFLICT-1");
  });

  it("explains UNDER_REPAIR -1 adjustment on existing stock and 0-delta/empty-custody on non-serviceable new receipt", () => {
    render(<RouterForm products={mockProducts} warehouses={mockWarehouses} onSubmit={vi.fn()} />);

    // New receipt + DAMAGED => 0 usable stock delta and empty custody notice
    fireEvent.change(screen.getByLabelText("الحالة الفيزيائية الابتدائية *"), {
      target: { value: "DAMAGED" },
    });
    expect(
      screen.getByText(/استلام شحنة جديدة بحالة غير صالحة للاستخدام يسجل تغيراً صفرياً \(\+0\)/)
    ).toBeTruthy();

    // Existing stock + UNDER_REPAIR => -1 stock adjustment notice
    fireEvent.click(screen.getByRole("button", { name: /تسجيل من رصيد المخزن الحالي/ }));
    fireEvent.change(screen.getByLabelText("الحالة الفيزيائية الابتدائية *"), {
      target: { value: "UNDER_REPAIR" },
    });
    expect(
      screen.getByText(/تسجيل جهاز قيد الصيانة من الرصيد الحالي سيقوم بخصم 1 من رصيد المخزن/)
    ).toBeTruthy();
  });

  it("excludes inactive products from onboarding selector while allowing active newly-created products", () => {
    render(
      <RouterForm
        products={[
          {
            id: "prod-active",
            name: "Active Router",
            sku: "ACT-01",
            isSerialized: true,
            isActive: true,
          },
          {
            id: "prod-inactive",
            name: "Retired Router",
            sku: "RET-01",
            isSerialized: true,
            isActive: false,
          },
          {
            id: "prod-new",
            name: "New Router Model",
            sku: "NEW-01",
            isSerialized: false,
            isActive: true,
          },
        ]}
        warehouses={mockWarehouses}
        onSubmit={vi.fn()}
      />
    );

    const select = screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *");
    expect(select.textContent).toContain("Active Router");
    expect(select.textContent).toContain("New Router Model");
    expect(select.textContent).not.toContain("Retired Router");
  });
});
