// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WarehouseForm, validateWarehouseForm } from "../warehouse-form";
import { Role, UserStatus, type EmployeeLookupDto } from "@alfahd/types";
import type { ManagerOption, ManagerSelector, WarehouseFormValues, WarehouseRow } from "../types";

afterEach(cleanup);

describe("WarehouseForm Component & Validation", () => {
  const mockWarehouse: WarehouseRow = {
    id: "wh-12345",
    name: "مخزن القاهرة المركزي",
    address: "شارع الطيران، مدينة نصر، القاهرة",
    latitude: 30.0561,
    longitude: 31.3301,
    geofenceRadiusMeters: 250,
    managerId: "mgr-admin-1",
    managerName: "أحمد عبد الله",
    isActive: true,
  };

  const mockManagers: ManagerOption[] = [
    {
      id: "mgr-admin-1",
      name: "أحمد عبد الله",
      role: "ADMIN",
      status: "ACTIVE",
    },
    {
      id: "mgr-staff-2",
      name: "محمود فوزي",
      role: "WAREHOUSE_STAFF",
      status: "ACTIVE",
    },
  ];

  describe("Client-side validation rules (validateWarehouseForm)", () => {
    it("validates valid warehouse form data successfully", () => {
      const validValues: WarehouseFormValues = {
        name: "مخزن الإسكندرية",
        address: "ميناء الإسكندرية، الرصيف 5",
        latitude: "31.2001",
        longitude: "29.9187",
        geofenceRadiusMeters: "150",
        managerId: "mgr-admin-1",
      };

      const result = validateWarehouseForm(validValues);
      expect(result.isValid).toBe(true);
      expect(Object.keys(result.errors)).toHaveLength(0);
    });

    it("rejects empty or whitespace-only name and address", () => {
      const invalidValues: WarehouseFormValues = {
        name: "   ",
        address: "",
        latitude: "30.0",
        longitude: "31.0",
        geofenceRadiusMeters: "150",
        managerId: "",
      };

      const result = validateWarehouseForm(invalidValues);
      expect(result.isValid).toBe(false);
      expect(result.errors.name).toBe("اسم المخزن مطلوب.");
      expect(result.errors.address).toBe("عنوان المخزن مطلوب.");
    });

    it("rejects name exceeding 255 characters", () => {
      const longName = "أ".repeat(256);
      const values: WarehouseFormValues = {
        name: longName,
        address: "عنوان صالح",
        latitude: "30.0",
        longitude: "31.0",
        geofenceRadiusMeters: "150",
        managerId: "",
      };

      const result = validateWarehouseForm(values);
      expect(result.isValid).toBe(false);
      expect(result.errors.name).toBe("اسم المخزن يجب ألا يتجاوز 255 حرفًا.");
    });

    it("enforces GPS latitude bounds [-90, 90]", () => {
      const resultLow = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "-90.0001",
        longitude: "31.0",
        geofenceRadiusMeters: "150",
        managerId: "",
      });
      expect(resultLow.isValid).toBe(false);
      expect(resultLow.errors.latitude).toBe("خط العرض يجب أن يكون رقمًا صالحًا بين -90 و90.");

      const resultHigh = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "90.0001",
        longitude: "31.0",
        geofenceRadiusMeters: "150",
        managerId: "",
      });
      expect(resultHigh.isValid).toBe(false);
      expect(resultHigh.errors.latitude).toBe("خط العرض يجب أن يكون رقمًا صالحًا بين -90 و90.");

      expect(
        validateWarehouseForm({
          name: "مخزن",
          address: "عنوان",
          latitude: "-90",
          longitude: "0",
          geofenceRadiusMeters: "150",
          managerId: "",
        }).isValid
      ).toBe(true);
    });

    it("enforces GPS longitude bounds [-180, 180]", () => {
      const resultLow = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "-180.001",
        geofenceRadiusMeters: "150",
        managerId: "",
      });
      expect(resultLow.isValid).toBe(false);
      expect(resultLow.errors.longitude).toBe("خط الطول يجب أن يكون رقمًا صالحًا بين -180 و180.");

      const resultHigh = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "180.001",
        geofenceRadiusMeters: "150",
        managerId: "",
      });
      expect(resultHigh.isValid).toBe(false);
      expect(resultHigh.errors.longitude).toBe("خط الطول يجب أن يكون رقمًا صالحًا بين -180 و180.");
    });

    it("enforces geofence radius bounds [50, 2000] and integer requirement", () => {
      const resultLow = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "31.0",
        geofenceRadiusMeters: "49",
        managerId: "",
      });
      expect(resultLow.isValid).toBe(false);

      const resultDec = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "31.0",
        geofenceRadiusMeters: "150.5",
        managerId: "",
      });
      expect(resultDec.isValid).toBe(false);
      expect(resultDec.errors.geofenceRadiusMeters).toBe(
        "نطاق السياج الجغرافي يجب أن يكون رقمًا صحيحًا بين 50 و 2000 متر."
      );
    });
  });

  describe("Interactive DOM Validation & Submission", () => {
    it("renders create form in RTL with 150m geofence default and calls onCancel", () => {
      const onCancel = vi.fn();
      const { container } = render(
        <WarehouseForm onSubmit={vi.fn()} onCancel={onCancel} managers={mockManagers} />
      );

      const form = container.querySelector("form");
      expect(form?.getAttribute("dir")).toBe("rtl");
      expect(form?.hasAttribute("novalidate")).toBe(true);

      const geofenceInput = screen.getByLabelText(/نطاق السياج الجغرافي/) as HTMLInputElement;
      expect(geofenceInput.value).toBe("150");

      fireEvent.click(screen.getByRole("button", { name: /إلغاء/ }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("blocks submission and displays Arabic errors with aria-invalid for invalid fields", () => {
      const onSubmit = vi.fn();
      render(<WarehouseForm onSubmit={onSubmit} managers={mockManagers} />);

      const nameInput = screen.getByLabelText(/اسم المخزن/) as HTMLInputElement;
      const addressInput = screen.getByLabelText(/عنوان المخزن/) as HTMLInputElement;
      const latInput = screen.getByLabelText(/خط العرض/) as HTMLInputElement;
      const lngInput = screen.getByLabelText(/خط الطول/) as HTMLInputElement;
      const geofenceInput = screen.getByLabelText(/نطاق السياج الجغرافي/) as HTMLInputElement;

      // Empty name/address + out-of-range lat/lng + non-integer geofence
      fireEvent.change(nameInput, { target: { value: "   " } });
      fireEvent.change(addressInput, { target: { value: "" } });
      fireEvent.change(latInput, { target: { value: "95" } });
      fireEvent.change(lngInput, { target: { value: "-190" } });
      fireEvent.change(geofenceInput, { target: { value: "150.5" } });

      fireEvent.click(screen.getByRole("button", { name: /إضافة المخزن/ }));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText("اسم المخزن مطلوب.")).toBeTruthy();
      expect(screen.getByText("عنوان المخزن مطلوب.")).toBeTruthy();
      expect(screen.getByText("خط العرض يجب أن يكون رقمًا صالحًا بين -90 و90.")).toBeTruthy();
      expect(screen.getByText("خط الطول يجب أن يكون رقمًا صالحًا بين -180 و180.")).toBeTruthy();
      expect(
        screen.getByText("نطاق السياج الجغرافي يجب أن يكون رقمًا صحيحًا بين 50 و 2000 متر.")
      ).toBeTruthy();

      expect(nameInput.getAttribute("aria-invalid")).toBe("true");
      expect(addressInput.getAttribute("aria-invalid")).toBe("true");
      expect(latInput.getAttribute("aria-invalid")).toBe("true");
      expect(lngInput.getAttribute("aria-invalid")).toBe("true");
      expect(geofenceInput.getAttribute("aria-invalid")).toBe("true");

      // Also verify > 255 char name fails client validation
      fireEvent.change(nameInput, { target: { value: "س".repeat(256) } });
      fireEvent.click(screen.getByRole("button", { name: /إضافة المخزن/ }));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText("اسم المخزن يجب ألا يتجاوز 255 حرفًا.")).toBeTruthy();
    });

    it("retains user-edited inputs, surfaces alert, and re-enables inputs when onSubmit rejects", async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValueOnce(new Error("اسم المخزن مكرر بالفعل في نفس النطاق الجغرافي"));

      render(<WarehouseForm onSubmit={onSubmit} onCancel={vi.fn()} managers={mockManagers} />);

      const nameInput = screen.getByLabelText(/اسم المخزن/) as HTMLInputElement;
      const addressInput = screen.getByLabelText(/عنوان المخزن/) as HTMLInputElement;
      const latInput = screen.getByLabelText(/خط العرض/) as HTMLInputElement;
      const lngInput = screen.getByLabelText(/خط الطول/) as HTMLInputElement;
      const geofenceInput = screen.getByLabelText(/نطاق السياج الجغرافي/) as HTMLInputElement;

      fireEvent.change(nameInput, { target: { value: "  مخزن المعادي  " } });
      fireEvent.change(addressInput, { target: { value: "  شارع 9، المعادي  " } });
      fireEvent.change(latInput, { target: { value: "29.9602" } });
      fireEvent.change(lngInput, { target: { value: "31.2569" } });
      fireEvent.change(geofenceInput, { target: { value: "200" } });

      fireEvent.click(screen.getByRole("button", { name: /إضافة المخزن/ }));

      await waitFor(() => {
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain("اسم المخزن مكرر بالفعل في نفس النطاق الجغرافي");
      });

      expect(onSubmit).toHaveBeenCalledWith({
        name: "مخزن المعادي",
        address: "شارع 9، المعادي",
        latitude: "29.9602",
        longitude: "31.2569",
        geofenceRadiusMeters: "200",
        managerId: "",
      });

      // Inputs retain user-edited values and are re-enabled after rejection settles
      expect(nameInput.value).toBe("  مخزن المعادي  ");
      expect(addressInput.value).toBe("  شارع 9، المعادي  ");
      expect(latInput.value).toBe("29.9602");
      expect(lngInput.value).toBe("31.2569");
      expect(geofenceInput.value).toBe("200");
      expect(nameInput.disabled).toBe(false);
      expect(
        (screen.getByRole("button", { name: /إضافة المخزن/ }) as HTMLButtonElement).disabled
      ).toBe(false);
    });

    it("disables all inputs and buttons when isSubmitting is true", () => {
      render(
        <WarehouseForm
          warehouse={mockWarehouse}
          onSubmit={vi.fn()}
          onCancel={vi.fn()}
          isSubmitting={true}
        />
      );

      expect((screen.getByLabelText(/اسم المخزن/) as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText(/عنوان المخزن/) as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText(/خط العرض/) as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText(/خط الطول/) as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText(/نطاق السياج الجغرافي/) as HTMLInputElement).disabled).toBe(
        true
      );
      expect(
        (screen.getByRole("button", { name: /جاري الحفظ/ }) as HTMLButtonElement).disabled
      ).toBe(true);
      expect((screen.getByRole("button", { name: /إلغاء/ }) as HTMLButtonElement).disabled).toBe(
        true
      );
    });

    it("preserves existing inactive or unlisted managerId on unrelated edit submission", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const warehouseWithInactiveMgr: WarehouseRow = {
        ...mockWarehouse,
        managerId: "inactive-mgr-99",
        managerName: "مدير متقاعد",
      };
      const selector: ManagerSelector = {
        options: { kind: "ready", value: mockManagers },
        search: "",
        onSearchChange: vi.fn(),
        currentOnly: {
          id: "inactive-mgr-99",
          name: "مدير متقاعد",
          reason: "inactive",
        },
      };

      render(
        <WarehouseForm
          warehouse={warehouseWithInactiveMgr}
          managers={selector}
          onSubmit={onSubmit}
        />
      );

      // Should display preserved inactive manager rather than "بدون مدير"
      expect(screen.getByText(/مدير متقاعد \(المدير الحالي معطل\)/)).toBeTruthy();

      // Edit only the warehouse name
      const nameInput = screen.getByLabelText(/اسم المخزن/) as HTMLInputElement;
      fireEvent.change(nameInput, { target: { value: "مخزن القاهرة المحدث" } });
      fireEvent.click(screen.getByRole("button", { name: /حفظ التعديلات/ }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith({
          name: "مخزن القاهرة المحدث",
          address: mockWarehouse.address,
          latitude: String(mockWarehouse.latitude),
          longitude: String(mockWarehouse.longitude),
          geofenceRadiusMeters: String(mockWarehouse.geofenceRadiusMeters),
          managerId: "inactive-mgr-99",
        });
      });
    });

    it("preserves warehouse.managerName when passed an array of managers excluding the current manager and filters out non-ACTIVE managers", () => {
      const lookupManagers: EmployeeLookupDto[] = [
        {
          id: "mgr-admin-1",
          name: "أحمد عبد الله",
          role: Role.ADMIN,
          status: UserStatus.ACTIVE,
          isEligible: true,
        },
        {
          id: "mgr-inactive-2",
          name: "سمير معطل",
          role: Role.WAREHOUSE_STAFF,
          status: UserStatus.INACTIVE,
          isEligible: false,
        },
        {
          id: "mgr-tech-3",
          name: "فني نشط",
          role: Role.TECHNICIAN,
          status: UserStatus.ACTIVE,
          isEligible: true,
        },
      ];

      const warehouseWithUnlistedMgr: WarehouseRow = {
        ...mockWarehouse,
        managerId: "mgr-unlisted-99",
        managerName: "خالد معطل",
      };

      render(
        <WarehouseForm
          warehouse={warehouseWithUnlistedMgr}
          managers={lookupManagers}
          onSubmit={vi.fn()}
        />
      );

      // Should preserve warehouse.managerName instead of showing "بيانات المدير الحالي غير متاحة"
      expect(screen.getByText(/خالد معطل \(المدير الحالي غير متاح\)/)).toBeTruthy();
      expect(screen.queryByText("بيانات المدير الحالي غير متاحة")).toBeNull();

      // Open selector dropdown: only ACTIVE ADMIN/WAREHOUSE_STAFF + preserved currentOnly appear
      fireEvent.click(screen.getByRole("button", { name: "اختيار مدير المخزن" }));
      const listbox = screen.getByRole("listbox", { name: "قائمة المديرين المؤهلين" });
      expect(listbox.textContent).toContain("أحمد عبد الله");
      expect(listbox.textContent).toContain("خالد معطل");
      expect(listbox.textContent).toContain("غير مدرج");
      expect(listbox.textContent).not.toContain("سمير معطل");
      expect(listbox.textContent).not.toContain("فني نشط");
    });
  });
});
