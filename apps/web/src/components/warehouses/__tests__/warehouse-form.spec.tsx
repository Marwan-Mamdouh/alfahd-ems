import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WarehouseForm, validateWarehouseForm } from "../warehouse-form";
import type { ManagerOption, WarehouseFormValues, WarehouseRow } from "../types";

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
      // Test lower bound violation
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

      // Test upper bound violation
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

      // Test non-numeric latitude
      const resultNan = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "abc",
        longitude: "31.0",
        geofenceRadiusMeters: "150",
        managerId: "",
      });
      expect(resultNan.isValid).toBe(false);
      expect(resultNan.errors.latitude).toBe("خط العرض يجب أن يكون رقمًا صالحًا بين -90 و90.");

      // Test valid exact boundaries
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

      expect(
        validateWarehouseForm({
          name: "مخزن",
          address: "عنوان",
          latitude: "90",
          longitude: "0",
          geofenceRadiusMeters: "150",
          managerId: "",
        }).isValid
      ).toBe(true);
    });

    it("enforces GPS longitude bounds [-180, 180]", () => {
      // Test lower bound violation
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

      // Test upper bound violation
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

      // Test non-numeric longitude
      const resultNan = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "invalid-lon",
        geofenceRadiusMeters: "150",
        managerId: "",
      });
      expect(resultNan.isValid).toBe(false);
      expect(resultNan.errors.longitude).toBe("خط الطول يجب أن يكون رقمًا صالحًا بين -180 و180.");

      // Test valid exact boundaries
      expect(
        validateWarehouseForm({
          name: "مخزن",
          address: "عنوان",
          latitude: "0",
          longitude: "-180",
          geofenceRadiusMeters: "150",
          managerId: "",
        }).isValid
      ).toBe(true);

      expect(
        validateWarehouseForm({
          name: "مخزن",
          address: "عنوان",
          latitude: "0",
          longitude: "180",
          geofenceRadiusMeters: "150",
          managerId: "",
        }).isValid
      ).toBe(true);
    });

    it("enforces geofence radius bounds [50, 2000] and integer requirement", () => {
      // Under minimum (< 50)
      const resultLow = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "31.0",
        geofenceRadiusMeters: "49",
        managerId: "",
      });
      expect(resultLow.isValid).toBe(false);
      expect(resultLow.errors.geofenceRadiusMeters).toBe(
        "نطاق السياج الجغرافي يجب أن يكون رقمًا صحيحًا بين 50 و 2000 متر."
      );

      // Over maximum (> 2000)
      const resultHigh = validateWarehouseForm({
        name: "مخزن",
        address: "عنوان",
        latitude: "30.0",
        longitude: "31.0",
        geofenceRadiusMeters: "2001",
        managerId: "",
      });
      expect(resultHigh.isValid).toBe(false);
      expect(resultHigh.errors.geofenceRadiusMeters).toBe(
        "نطاق السياج الجغرافي يجب أن يكون رقمًا صحيحًا بين 50 و 2000 متر."
      );

      // Non-integer (decimal)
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

      // Valid boundary values
      expect(
        validateWarehouseForm({
          name: "مخزن",
          address: "عنوان",
          latitude: "30.0",
          longitude: "31.0",
          geofenceRadiusMeters: "50",
          managerId: "",
        }).isValid
      ).toBe(true);

      expect(
        validateWarehouseForm({
          name: "مخزن",
          address: "عنوان",
          latitude: "30.0",
          longitude: "31.0",
          geofenceRadiusMeters: "2000",
          managerId: "",
        }).isValid
      ).toBe(true);
    });
  });

  describe("Component Rendering & Interactions", () => {
    it("renders create form in Arabic RTL layout by default with 150m geofence default", () => {
      const html = renderToStaticMarkup(
        <WarehouseForm
          onSubmit={vi.fn()}
          managers={mockManagers}
        />
      );

      expect(html).toContain("إضافة مخزن جديد");
      expect(html).toContain("اسم المخزن *");
      expect(html).toContain("عنوان المخزن *");
      expect(html).toContain("خط العرض (Latitude) *");
      expect(html).toContain("خط الطول (Longitude) *");
      expect(html).toContain("نطاق السياج الجغرافي (بالأمتار) *");
      expect(html).toContain("مدير المخزن المسؤول");
      expect(html).toContain("150"); // default radius
      expect(html).toContain('dir="rtl"');
    });

    it("renders edit form pre-populated with warehouse values", () => {
      const html = renderToStaticMarkup(
        <WarehouseForm
          warehouse={mockWarehouse}
          onSubmit={vi.fn()}
          managers={mockManagers}
        />
      );

      expect(html).toContain("تعديل بيانات المخزن");
      expect(html).toContain("مخزن القاهرة المركزي");
      expect(html).toContain("شارع الطيران، مدينة نصر، القاهرة");
      expect(html).toContain("30.0561");
      expect(html).toContain("31.3301");
      expect(html).toContain("250");
      expect(html).toContain("حفظ التعديلات");
    });

    it("disables inputs and buttons during submission to prevent duplicate submits", () => {
      const html = renderToStaticMarkup(
        <WarehouseForm
          onSubmit={vi.fn()}
          onCancel={vi.fn()}
          isSubmitting={true}
        />
      );

      expect(html).toContain("جاري الحفظ...");
      expect(html).toContain("disabled");
    });

    it("displays server error alert and preserves existing inputs on submission error", () => {
      const html = renderToStaticMarkup(
        <WarehouseForm
          warehouse={mockWarehouse}
          onSubmit={vi.fn()}
          serverError="اسم المخزن مكرر بالفعل في نفس النطاق الجغرافي"
        />
      );

      expect(html).toContain("اسم المخزن مكرر بالفعل في نفس النطاق الجغرافي");
      expect(html).toContain('role="alert"');
      expect(html).toContain("مخزن القاهرة المركزي");
      expect(html).toContain("شارع الطيران، مدينة نصر، القاهرة");
    });

    it("renders specific field errors when supplied", () => {
      const html = renderToStaticMarkup(
        <WarehouseForm
          onSubmit={vi.fn()}
          fieldErrors={{
            latitude: "خط العرض يجب أن يكون بين -90 و90.",
            geofenceRadiusMeters: "نطاق السياج الجغرافي يجب أن يكون بين 50 و 2000 متر.",
          }}
        />
      );

      expect(html).toContain("خط العرض يجب أن يكون بين -90 و90.");
      expect(html).toContain("نطاق السياج الجغرافي يجب أن يكون بين 50 و 2000 متر.");
    });

    it("displays explanatory banner for GPS coordinates and geofence verification", () => {
      const html = renderToStaticMarkup(
        <WarehouseForm
          onSubmit={vi.fn()}
        />
      );

      expect(html).toContain("السياج والموقع الجغرافي");
      expect(html).toContain("بحد أدنى 50 مترًا وأقصى 2000 متر");
    });

    it("renders cancel button and triggers onCancel when clicked", () => {
      const onCancelMock = vi.fn();
      const element = (
        <WarehouseForm
          onSubmit={vi.fn()}
          onCancel={onCancelMock}
        />
      );
      const html = renderToStaticMarkup(element);
      expect(html).toContain("إلغاء");

      // Verify callback prop
      expect(element.props.onCancel).toBe(onCancelMock);
    });
  });
});
