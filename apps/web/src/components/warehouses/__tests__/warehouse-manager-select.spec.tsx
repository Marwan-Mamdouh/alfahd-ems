import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  WarehouseManagerSelect,
  getRoleBadgeText,
  resolveManagerDisplay,
} from "../warehouse-manager-select";
import type { ManagerOption, Remote } from "../types";

describe("WarehouseManagerSelect Component & Logic", () => {
  const mockOptions: ManagerOption[] = [
    {
      id: "mgr-admin-1",
      name: "سامح إبراهيم",
      role: "ADMIN",
      status: "ACTIVE",
    },
    {
      id: "mgr-staff-2",
      name: "كريم ممدوح",
      role: "WAREHOUSE_STAFF",
      status: "ACTIVE",
    },
  ];

  describe("Role formatting & display resolver", () => {
    it("formats role badges accurately using centralized getRoleBadgeText", () => {
      expect(getRoleBadgeText("ADMIN")).toBe("مدير نظام");
      expect(getRoleBadgeText("WAREHOUSE_STAFF")).toBe("أمين مخزن");
    });

    it("resolves empty value to default unassigned label", () => {
      const res = resolveManagerDisplay("", mockOptions);
      expect(res.label).toBe("بدون مدير مخزن حاليًا");
      expect(res.isUnavailable).toBe(false);
      expect(res.isCurrentOnly).toBe(false);
    });

    it("resolves existing matched manager with name and role", () => {
      const res = resolveManagerDisplay("mgr-admin-1", mockOptions);
      expect(res.label).toBe("سامح إبراهيم (مدير نظام)");
      expect(res.isUnavailable).toBe(false);
    });

    it("resolves inactive current manager with authoritative currentOnly badge", () => {
      const res = resolveManagerDisplay("inactive-mgr-9", mockOptions, {
        id: "inactive-mgr-9",
        name: "عادل عبد المنعم",
        reason: "inactive",
      });
      expect(res.label).toBe("عادل عبد المنعم (المدير الحالي معطل)");
      expect(res.isCurrentOnly).toBe(true);
      expect(res.isUnavailable).toBe(false);
    });

    it("preserves existing manager when ID is not found in options and no currentOnly provided", () => {
      // Critical Review Finding E: Never display "بدون مدير" when an ID is present!
      const res = resolveManagerDisplay("unknown-mgr-99", mockOptions);
      expect(res.label).toBe("بيانات المدير الحالي غير متاحة");
      expect(res.isUnavailable).toBe(true);
      expect(res.isCurrentOnly).toBe(false);
    });
  });

  describe("Component Rendering & Accessibility", () => {
    it("renders default empty state when no manager is selected", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value=""
          onChange={vi.fn()}
          options={mockOptions}
        />
      );

      expect(html).toContain("مدير المخزن المسؤول");
      expect(html).toContain("بدون مدير مخزن حاليًا");
      expect(html).toContain("يقتصر الاختيار على الموظفين النشطين بصلاحية مدير نظام أو أمين مخزن فقط");
    });

    it("renders selected active manager with role label and zero PII", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value="mgr-admin-1"
          onChange={vi.fn()}
          options={mockOptions}
        />
      );

      expect(html).toContain("سامح إبراهيم");
      expect(html).toContain("مدير نظام");
      // Ensure no PII is exposed
      expect(html).not.toContain("nationalId");
      expect(html).not.toContain("@alfahd.com");
      expect(html).not.toContain("010");
    });

    it("preserves existing manager selection during unrelated edit when ID not in options", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value="unlisted-mgr-77"
          onChange={vi.fn()}
          options={mockOptions}
        />
      );

      // Must display honest unavailable state, never claim "بدون مدير"
      expect(html).toContain("بيانات المدير الحالي غير متاحة");
      expect(html).toContain("بيانات المدير غير متاحة");
      expect(html).not.toContain("بدون مدير مخزن حاليًا");
    });

    it("supports currentOnly fallback when current manager is inactive", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value="inactive-mgr-9"
          onChange={vi.fn()}
          options={mockOptions}
          currentOnly={{
            id: "inactive-mgr-9",
            name: "عادل عبد المنعم",
            reason: "inactive",
          }}
        />
      );

      expect(html).toContain("عادل عبد المنعم");
      expect(html).toContain("المدير الحالي معطل");
    });

    it("renders remote loading state when Remote options are loading", () => {
      const remoteLoading: Remote<readonly ManagerOption[]> = {
        kind: "loading",
      };

      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value=""
          onChange={vi.fn()}
          options={remoteLoading}
        />
      );

      expect(html).toContain("جاري تحميل قائمة المديرين...");
      expect(html).toContain("disabled");
    });

    it("surfaces remote error message and retry button when dropdown is closed", () => {
      const retryMock = vi.fn();
      const remoteError: Remote<readonly ManagerOption[]> = {
        kind: "error",
        message: "فشل استرجاع قائمة المديرين من الخادم",
        retry: retryMock,
      };

      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value=""
          onChange={vi.fn()}
          options={remoteError}
        />
      );

      // Must be rendered in testid="remote-error-banner" outside dropdown
      expect(html).toContain('data-testid="remote-error-banner"');
      expect(html).toContain("فشل استرجاع قائمة المديرين من الخادم");
      expect(html).toContain("إعادة المحاولة");
    });

    it("ensures clear button is a valid sibling control without nested interactive elements", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value="mgr-admin-1"
          onChange={vi.fn()}
          options={mockOptions}
        />
      );

      // Clear button must have aria-label and be present
      expect(html).toContain('aria-label="إلغاء اختيار المدير"');
      // Verify no invalid nested <span role="button">
      expect(html).not.toContain('<span role="button"');
    });

    it("disables select trigger when disabled prop is true", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagerSelect
          value=""
          onChange={vi.fn()}
          options={mockOptions}
          disabled={true}
        />
      );

      expect(html).toContain("disabled");
      expect(html).toContain("cursor-not-allowed");
    });
  });
});
