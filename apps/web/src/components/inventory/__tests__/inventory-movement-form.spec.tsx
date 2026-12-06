// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { InventoryMovementForm } from "../inventory-movement-form";
import type { ItemSelectOption, SelectOption } from "../types";

afterEach(() => {
  cleanup();
});

describe("InventoryMovementForm Component — Interactive Workflows & Guardrails", () => {
  const mockItems: ItemSelectOption[] = [
    { id: "item-1", name: "كابل إنترنت CAT6", isSerialized: false },
    { id: "item-2", name: "راوتر TP-Link Archer C6", isSerialized: true },
    { id: "item-3", name: "محول ألياف بصرية SFP", isSerialized: false },
  ];

  const mockWarehouses: SelectOption[] = [
    { id: "wh-1", name: "المخزن الرئيسي" },
    { id: "wh-2", name: "مخزن الجيزة" },
  ];

  const mockTechnicians: SelectOption[] = [
    { id: "tech-1", name: "محمود أحمد (فني شبكات)" },
    { id: "tech-2", name: "علي حسن (فني صيانة)" },
  ];

  describe("1. Five Movement Workflows (Interactive Submission)", () => {
    it("submits INBOUND_SUPPLIER with trimmed supplierName and notes", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.WAREHOUSE_STAFF}
          onSubmit={onSubmit}
        />
      );

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: "25" } });
      fireEvent.change(screen.getByLabelText("اسم المورد *"), {
        target: { value: "  شركة النور للتوريدات  " },
      });
      fireEvent.change(screen.getByLabelText("ملاحظات"), {
        target: { value: "  شحنة رقم 101  " },
      });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });

      expect(onSubmit).toHaveBeenCalledWith({
        itemId: "item-1",
        warehouseId: "wh-1",
        type: "INBOUND_SUPPLIER",
        quantity: "25",
        technicianId: "",
        supplierName: "شركة النور للتوريدات",
        toWarehouseId: undefined,
        newQuantity: undefined,
        notes: "شحنة رقم 101",
      });
    });

    it("switches to OUTBOUND_TECHNICIAN and submits selected technician", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.WAREHOUSE_STAFF}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /صرف لفني/ }));
      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("مخزن الصرف *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: "4" } });
      fireEvent.change(screen.getByLabelText("الفني المستلم *"), { target: { value: "tech-1" } });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "OUTBOUND_TECHNICIAN",
          itemId: "item-1",
          warehouseId: "wh-1",
          technicianId: "tech-1",
          quantity: "4",
          supplierName: "",
        })
      );
    });

    it("disables technician selector and shows warning when technicians list is empty", () => {
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={[]}
          userRole={Role.ADMIN}
          initialType="OUTBOUND_TECHNICIAN"
          onSubmit={vi.fn()}
        />
      );

      const techSelect = screen.getByLabelText("الفني المستلم *") as HTMLSelectElement;
      expect(techSelect.disabled).toBe(true);
      expect(screen.getByText("لا يوجد فنيين نشطين متاحين")).toBeTruthy();
      expect(
        screen.getByText("لا يمكن إتمام العملية لعدم وجود فنيين نشطين مسجلين في النظام.")
      ).toBeTruthy();
    });

    it("switches to RETURN_TECHNICIAN and submits return payload", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.WAREHOUSE_STAFF}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /مرتجع فني/ }));
      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-3" } });
      fireEvent.change(screen.getByLabelText("مخزن الاستلام *"), { target: { value: "wh-2" } });
      fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: "2" } });
      fireEvent.change(screen.getByLabelText("الفني المرتجع منه *"), {
        target: { value: "tech-2" },
      });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "RETURN_TECHNICIAN",
          itemId: "item-3",
          warehouseId: "wh-2",
          technicianId: "tech-2",
          quantity: "2",
        })
      );
    });

    it("switches to TRANSFER_WAREHOUSE and submits source and destination warehouses", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.WAREHOUSE_STAFF}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /تحويل مخزني/ }));
      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن المصدر *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("المخزن المستلم (الوجهة) *"), {
        target: { value: "wh-2" },
      });
      fireEvent.change(screen.getByLabelText("الكمية المحولة *"), { target: { value: "10" } });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "TRANSFER_WAREHOUSE",
          itemId: "item-1",
          warehouseId: "wh-1",
          toWarehouseId: "wh-2",
          quantity: "10",
        })
      );
    });

    it("allows ADMIN to select ADJUSTMENT with newQuantity=0 and mandatory notes", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /تسوية جردية/ }));
      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الرصيد الفعلي بعد الجرد *"), {
        target: { value: "0" },
      });
      fireEvent.change(screen.getByLabelText("ملاحظات ومبررات التسوية الجردية (إجباري) *"), {
        target: { value: "جرد فعلي شهري - تصفير العجز" },
      });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "ADJUSTMENT",
          itemId: "item-1",
          warehouseId: "wh-1",
          newQuantity: "0",
          notes: "جرد فعلي شهري - تصفير العجز",
        })
      );
    });
  });

  describe("2. Role-Based Access Control (Default-Deny ADJUSTMENT)", () => {
    it.each([
      ["undefined role", undefined],
      ["null role", null],
      ["WAREHOUSE_STAFF", Role.WAREHOUSE_STAFF],
      ["TECHNICIAN", Role.TECHNICIAN],
      ["CS", Role.CS],
    ])(
      "denies ADJUSTMENT option, controls, and initialType override for %s",
      async (_label, role) => {
        const onSubmit = vi.fn();
        render(
          <InventoryMovementForm
            items={mockItems}
            warehouses={mockWarehouses}
            technicians={mockTechnicians}
            userRole={role}
            initialType="ADJUSTMENT"
            onSubmit={onSubmit}
          />
        );

        expect(screen.queryByRole("button", { name: /تسوية جردية/ })).toBeNull();
        expect(screen.queryByLabelText("الرصيد الفعلي بعد الجرد *")).toBeNull();
        expect(
          screen.queryByLabelText("ملاحظات ومبررات التسوية الجردية (إجباري) *")
        ).toBeNull();

        fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
        fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
        fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: "3" } });
        fireEvent.change(screen.getByLabelText("اسم المورد *"), {
          target: { value: "مورد" },
        });
        fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

        await waitFor(() => {
          expect(onSubmit).toHaveBeenCalledTimes(1);
        });
        expect(onSubmit.mock.calls[0][0].type).toBe("INBOUND_SUPPLIER");
      }
    );
  });

  describe("3. Client-Side Validation & Guardrails", () => {
    it("blocks empty required fields and invalid/negative quantities for regular movements", () => {
      const onSubmit = vi.fn();
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText("يرجى اختيار صنف صحيح.")).toBeTruthy();
      expect(screen.getByText("يرجى اختيار مخزن صحيح.")).toBeTruthy();
      expect(screen.getByText("الكمية يجب أن تكون عددًا صحيحًا أكبر من صفر.")).toBeTruthy();
      expect(screen.getByText("اسم المورد مطلوب عند تسجيل الوارد.")).toBeTruthy();

      // Negative & decimal quantities
      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("اسم المورد *"), { target: { value: "مورد" } });

      for (const badQty of ["0", "-5", "1.5"]) {
        fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: badQty } });
        fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));
        expect(screen.getByText("الكمية يجب أن تكون عددًا صحيحًا أكبر من صفر.")).toBeTruthy();
      }
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("prevents same-warehouse transfer even when source is changed to match destination", () => {
      const onSubmit = vi.fn();
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.WAREHOUSE_STAFF}
          initialType="TRANSFER_WAREHOUSE"
          onSubmit={onSubmit}
        />
      );

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن المستلم (الوجهة) *"), {
        target: { value: "wh-1" },
      });
      // Select wh-1 as source after wh-1 was chosen as destination
      fireEvent.change(screen.getByLabelText("المخزن المصدر *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الكمية المحولة *"), { target: { value: "5" } });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(
        screen.getByText("لا يمكن التحويل لنفس المخزن المصدر. يرجى اختيار مخزن مختلف.")
      ).toBeTruthy();
    });

    it("requires non-empty adjustment reason and non-negative integer newQuantity", () => {
      const onSubmit = vi.fn();
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          initialType="ADJUSTMENT"
          onSubmit={onSubmit}
        />
      );

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الرصيد الفعلي بعد الجرد *"), {
        target: { value: "-2" },
      });
      fireEvent.change(screen.getByLabelText("ملاحظات ومبررات التسوية الجردية (إجباري) *"), {
        target: { value: "   " },
      });

      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(
        screen.getByText("الرصيد الجديد يجب أن يكون عددًا صحيحًا صفر أو أكبر.")
      ).toBeTruthy();
      expect(
        screen.getByText("ملاحظات ومبررات التسوية الجردية مطلوبة إجباريًا لأغراض التدقيق الرقابي.")
      ).toBeTruthy();
    });

    it("blocks quantity submission when a serialized product is selected", () => {
      const onSubmit = vi.fn();
      const { container } = render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onSubmit={onSubmit}
        />
      );

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-2" } });

      expect(
        screen.getByText("صنف خاضع للتتبع بالسيريال (راوتر / جهاز معرّف)")
      ).toBeTruthy();
      expect((screen.getByLabelText("الصنف *") as HTMLSelectElement).disabled).toBe(false);
      expect((screen.getByLabelText("المخزن *") as HTMLSelectElement).disabled).toBe(true);
      expect((screen.getByLabelText("الكمية *") as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText("اسم المورد *") as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText("ملاحظات") as HTMLTextAreaElement).disabled).toBe(true);

      const submitBtn = screen.getByRole("button", { name: "تسجيل الحركة" }) as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);

      const form = container.querySelector("form")!;
      fireEvent.submit(form);
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("handles optional router navigation cleanly without hardcoded /routers-preview", () => {
      const { rerender } = render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onSubmit={vi.fn()}
        />
      );

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-2" } });
      expect(screen.queryByRole("link", { name: /الانتقال إلى شاشة الراوترات/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /الانتقال إلى شاشة الراوترات/ })).toBeNull();

      rerender(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          routersHref="/routers"
          onSubmit={vi.fn()}
        />
      );
      const link = screen.getByRole("link", { name: /الانتقال إلى شاشة الراوترات/ });
      expect(link.getAttribute("href")).toBe("/routers");

      const onNavigateToRouters = vi.fn();
      rerender(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onNavigateToRouters={onNavigateToRouters}
          onSubmit={vi.fn()}
        />
      );
      const navBtn = screen.getByRole("button", { name: /الانتقال إلى شاشة الراوترات/ });
      fireEvent.click(navBtn);
      expect(onNavigateToRouters).toHaveBeenCalledTimes(1);
    });

    it("accepts supplierName up to 255 characters and rejects longer values", async () => {
      const onSubmit = vi.fn();
      render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onSubmit={onSubmit}
        />
      );

      const supplierInput = screen.getByLabelText("اسم المورد *") as HTMLInputElement;
      expect(supplierInput.getAttribute("maxLength")).toBe("255");

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: "5" } });

      fireEvent.change(supplierInput, { target: { value: "أ".repeat(256) } });
      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      expect(screen.getByText("اسم المورد يجب ألا يتجاوز 255 حرفًا.")).toBeTruthy();
      expect(onSubmit).not.toHaveBeenCalled();

      const validSupplier = "م".repeat(255);
      fireEvent.change(supplierInput, { target: { value: validSupplier } });
      fireEvent.click(screen.getByRole("button", { name: "تسجيل الحركة" }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            type: "INBOUND_SUPPLIER",
            supplierName: validSupplier,
          })
        );
      });
    });
  });

  describe("4. Error Preservation, Duplicate Submit Prevention & RTL Layout", () => {
    it("preserves user input when server rejects and prevents duplicate submissions while pending", async () => {
      let rejectFirst!: (err: Error) => void;
      const onSubmit = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectFirst = reject;
          })
      );

      const { container } = render(
        <InventoryMovementForm
          items={mockItems}
          warehouses={mockWarehouses}
          technicians={mockTechnicians}
          userRole={Role.ADMIN}
          onSubmit={onSubmit}
        />
      );

      const form = container.querySelector("form")!;
      expect(form.getAttribute("dir")).toBe("rtl");

      fireEvent.change(screen.getByLabelText("الصنف *"), { target: { value: "item-1" } });
      fireEvent.change(screen.getByLabelText("المخزن *"), { target: { value: "wh-1" } });
      fireEvent.change(screen.getByLabelText("الكمية *"), { target: { value: "15" } });
      fireEvent.change(screen.getByLabelText("اسم المورد *"), {
        target: { value: "مورد الشرق" },
      });

      const submitBtn = screen.getByRole("button", { name: "تسجيل الحركة" }) as HTMLButtonElement;
      fireEvent.click(submitBtn);
      fireEvent.click(submitBtn);
      fireEvent.submit(form);

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "جاري التسجيل..." }).hasAttribute("disabled")).toBe(
        true
      );

      rejectFirst(new Error("الكمية المطلوبة تتجاوز الرصيد المتاح في المخزن"));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeTruthy();
      });

      expect(
        screen.getByText("الكمية المطلوبة تتجاوز الرصيد المتاح في المخزن")
      ).toBeTruthy();
      expect((screen.getByLabelText("اسم المورد *") as HTMLInputElement).value).toBe("مورد الشرق");
      expect((screen.getByLabelText("الكمية *") as HTMLInputElement).value).toBe("15");
    });
  });
});
