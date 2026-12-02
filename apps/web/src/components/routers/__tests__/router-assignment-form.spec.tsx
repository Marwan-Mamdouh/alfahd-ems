// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterAssignmentForm } from "../router-assignment-form";
import type { RouterRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("RouterAssignmentForm Component (Eligibility & Assignment Interaction)", () => {
  const eligibleRouter: RouterRow = {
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

  const damagedRouter: RouterRow = {
    ...eligibleRouter,
    id: "router-damaged",
    serialNumber: "TPL-DAMAGED-999",
    physicalCondition: "DAMAGED",
  };

  const nonWarehouseRouter: RouterRow = {
    ...eligibleRouter,
    id: "router-no-wh",
    serialNumber: "TPL-NOWH-888",
    warehouseId: null,
    warehouseName: null,
    externalLocation: "مركز صيانة",
  };

  const mockTechnicians = [
    { id: "tech-1", name: "محمود أحمد" },
    { id: "tech-2", name: "علي حسن" },
  ];

  it("excludes DAMAGED and non-warehouse routers and submits valid assignment", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <RouterAssignmentForm
        routers={[eligibleRouter, damagedRouter, nonWarehouseRouter]}
        technicians={mockTechnicians}
        onSubmit={onSubmit}
      />
    );

    expect((container.querySelector("form") as HTMLFormElement).getAttribute("dir")).toBe("rtl");
    expect(screen.queryByText(/TPL-DAMAGED-999/)).toBeNull();
    expect(screen.queryByText(/TPL-NOWH-888/)).toBeNull();

    // Required validation
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الصرف والتسليم" }));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("اختر جهاز الراوتر *"), {
      target: { value: "router-1" },
    });
    fireEvent.change(screen.getByLabelText("الفني المستلم (المسؤول عن العهدة) *"), {
      target: { value: "tech-1" },
    });
    fireEvent.change(screen.getByLabelText("ملاحظات الصرف وأمر العمل"), {
      target: { value: "  تسليم بكابل الباور  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "تأكيد الصرف والتسليم" }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        routerId: "router-1",
        technicianId: "tech-1",
        notes: "تسليم بكابل الباور",
      });
    });
  });

  it("disables technician selection when empty and preserves inputs on failure", async () => {
    const { rerender } = render(
      <RouterAssignmentForm routers={[eligibleRouter]} technicians={[]} onSubmit={vi.fn()} />
    );

    expect(
      (screen.getByLabelText("الفني المستلم (المسؤول عن العهدة) *") as HTMLSelectElement).disabled
    ).toBe(true);
    expect(
      screen.getByText("لا يمكن صرف الراوتر لعدم وجود فنيين نشطين مسجلين في النظام حالياً.")
    ).toBeTruthy();

    const onSubmit = vi.fn().mockRejectedValue(new Error("فشل الصرف (409)"));
    rerender(
      <RouterAssignmentForm
        routers={[eligibleRouter]}
        technicians={mockTechnicians}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText("اختر جهاز الراوتر *"), {
      target: { value: "router-1" },
    });
    fireEvent.change(screen.getByLabelText("الفني المستلم (المسؤول عن العهدة) *"), {
      target: { value: "tech-2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الصرف والتسليم" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("فشل الصرف (409)")).toBeTruthy();
    expect(
      (screen.getByLabelText("الفني المستلم (المسؤول عن العهدة) *") as HTMLSelectElement).value
    ).toBe("tech-2");
  });

  it("renders conflict prop alert while preserving input and preventing duplicate submit while pending", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveSubmit = res;
        })
    );

    const { rerender } = render(
      <RouterAssignmentForm
        routers={[eligibleRouter]}
        technicians={mockTechnicians}
        onSubmit={onSubmit}
        conflict="الراوتر لم يعد متاحاً (409)"
      />
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("الراوتر لم يعد متاحاً (409)")).toBeTruthy();

    rerender(
      <RouterAssignmentForm
        routers={[eligibleRouter]}
        technicians={mockTechnicians}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText("اختر جهاز الراوتر *"), {
      target: { value: "router-1" },
    });
    fireEvent.change(screen.getByLabelText("الفني المستلم (المسؤول عن العهدة) *"), {
      target: { value: "tech-1" },
    });

    const submitBtn = screen.getByRole("button", { name: "تأكيد الصرف والتسليم" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "جاري التخصيص..." }).hasAttribute("disabled")).toBe(
      true
    );

    resolveSubmit();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "تأكيد الصرف والتسليم" })).toBeTruthy();
    });
  });

  it("filters out ineligible or inactive technicians from selection", () => {
    render(
      <RouterAssignmentForm
        routers={[eligibleRouter]}
        technicians={[
          { id: "tech-active", name: "فني مؤهل", isEligible: true, status: "ACTIVE" },
          { id: "tech-ineligible", name: "فني غير مؤهل", isEligible: false, status: "ACTIVE" },
          { id: "tech-leave", name: "فني في إجازة", isEligible: true, status: "ON_LEAVE" },
        ]}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("فني مؤهل")).toBeTruthy();
    expect(screen.queryByText("فني غير مؤهل")).toBeNull();
    expect(screen.queryByText("فني في إجازة")).toBeNull();
  });
});
