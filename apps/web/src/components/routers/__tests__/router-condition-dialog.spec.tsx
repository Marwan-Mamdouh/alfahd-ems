// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterConditionDialog } from "../router-condition-dialog";
import type { RouterRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("RouterConditionDialog Component (Condition, External Location, Terminal Block & Keyboard)", () => {
  const mockRouter: RouterRow = {
    id: "router-1",
    serialNumber: "TPL-2026-00001",
    productId: "prod-1",
    productName: "TP-Link Archer C6",
    status: "AVAILABLE",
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

  it("validates external repair location and reason before submitting", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <RouterConditionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText("الحالة الفيزيائية الجديدة *"), {
      target: { value: "DAMAGED" },
    });
    fireEvent.click(screen.getByRole("button", { name: "موقع صيانة خارجي" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByText("يرجى تحديد وصف الموقع الخارجي (مثل: ورشة الصيانة المركزية).")
    ).toBeTruthy();
    expect(screen.getByText("سبب التعديل مطلوب لتوثيق السجل الرقابي.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("وصف الموقع الخارجي *"), {
      target: { value: "مركز صيانة المعادي" },
    });
    fireEvent.change(
      screen.getByLabelText("سبب التعديل أو تقرير الفحص (مطلوب للتدقيق الرقابي) *"),
      {
        target: { value: "عطل في وحدة التغذية" },
      }
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        physicalCondition: "DAMAGED",
        locationType: "external",
        warehouseId: undefined,
        externalLocation: "مركز صيانة المعادي",
        reason: "عطل في وحدة التغذية",
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("blocks terminal DECOMMISSIONED state and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <RouterConditionDialog
        router={{ ...mockRouter, status: "DECOMMISSIONED" }}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("حالة نهائية غير قابلة للتعديل")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "حفظ التعديل" })).toBeNull();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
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
      <RouterConditionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "موقع صيانة خارجي" }));
    fireEvent.change(screen.getByLabelText("وصف الموقع الخارجي *"), {
      target: { value: "ورشة الدقي" },
    });
    fireEvent.change(
      screen.getByLabelText("سبب التعديل أو تقرير الفحص (مطلوب للتدقيق الرقابي) *"),
      {
        target: { value: "نقل للفحص الدوري" },
      }
    );

    const submitBtn = screen.getByRole("button", { name: "حفظ التعديل" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "جاري الحفظ..." }).hasAttribute("disabled")).toBe(
      true
    );

    rejectSubmit(new Error("تعذر الحفظ بسبب تعارض"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("تعذر الحفظ بسبب تعارض")).toBeTruthy();
    expect((screen.getByLabelText("وصف الموقع الخارجي *") as HTMLInputElement).value).toBe(
      "ورشة الدقي"
    );

    rerender(
      <RouterConditionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
        conflict="تعارض في المخزون (409)"
      />
    );
    expect(screen.getByText("تعارض في المخزون (409)")).toBeTruthy();

    rerender(
      <RouterConditionDialog
        router={mockRouter}
        warehouses={mockWarehouses}
        isOpen={false}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );
    rerender(
      <RouterConditionDialog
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
          "سبب التعديل أو تقرير الفحص (مطلوب للتدقيق الرقابي) *"
        ) as HTMLTextAreaElement
      ).value
    ).toBe("");
  });

  it("allows condition-only updates with unchanged location on technician-held routers", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const techRouter: RouterRow = {
      ...mockRouter,
      status: "ASSIGNED_TO_TECHNICIAN",
      warehouseId: null,
      warehouseName: null,
      externalLocation: null,
      currentHolderType: "TECHNICIAN",
      currentHolderId: "tech-1",
    };

    render(
      <RouterConditionDialog
        router={techRouter}
        warehouses={mockWarehouses}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText("الحالة الفيزيائية الجديدة *"), {
      target: { value: "DAMAGED" },
    });
    fireEvent.change(
      screen.getByLabelText("سبب التعديل أو تقرير الفحص (مطلوب للتدقيق الرقابي) *"),
      {
        target: { value: "سقط أثناء النقل" },
      }
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        physicalCondition: "DAMAGED",
        locationType: "unchanged",
        warehouseId: undefined,
        externalLocation: undefined,
        reason: "سقط أثناء النقل",
      });
    });
  });
});
