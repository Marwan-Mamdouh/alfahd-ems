// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  WarehouseManagerSelect,
  getRoleBadgeText,
  resolveManagerDisplay,
} from "../warehouse-manager-select";
import type { ManagerOption, Remote } from "../types";

afterEach(cleanup);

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
      const res = resolveManagerDisplay("unknown-mgr-99", mockOptions);
      expect(res.label).toBe("بيانات المدير الحالي غير متاحة");
      expect(res.isUnavailable).toBe(true);
      expect(res.isCurrentOnly).toBe(false);
    });
  });

  describe("Interactive Selection, Keyboard Navigation & Accessibility", () => {
    it("opens on click, filters by search, and excludes non-ACTIVE or non-eligible roles", () => {
      const mixedOptions = [
        ...mockOptions,
        {
          id: "mgr-inactive-3",
          name: "موظف معطل",
          role: "ADMIN",
          status: "INACTIVE",
        },
        {
          id: "mgr-tech-4",
          name: "فني صيانة",
          role: "TECHNICIAN",
          status: "ACTIVE",
        },
        {
          id: "mgr-cs-5",
          name: "موظف خدمة عملاء",
          role: "CS",
          status: "ACTIVE",
        },
      ] as unknown as ManagerOption[];

      const onChange = vi.fn();
      render(<WarehouseManagerSelect value="" onChange={onChange} options={mixedOptions} />);

      const trigger = screen.getByRole("button", { name: "اختيار مدير المخزن" });
      fireEvent.click(trigger);

      const listbox = screen.getByRole("listbox", { name: "قائمة المديرين المؤهلين" });
      const searchInput = screen.getByLabelText("البحث عن مدير");

      // Search input must NOT be inside role="listbox"
      expect(listbox.contains(searchInput)).toBe(false);

      // Eligible options appear; inactive/other roles are filtered out
      expect(within(listbox).getByText("سامح إبراهيم")).toBeTruthy();
      expect(within(listbox).getByText("كريم ممدوح")).toBeTruthy();
      expect(within(listbox).queryByText("موظف معطل")).toBeNull();
      expect(within(listbox).queryByText("فني صيانة")).toBeNull();
      expect(within(listbox).queryByText("موظف خدمة عملاء")).toBeNull();

      // Search filters options
      fireEvent.change(searchInput, { target: { value: "كريم" } });
      expect(within(listbox).queryByText("سامح إبراهيم")).toBeNull();
      expect(within(listbox).getByText("كريم ممدوح")).toBeTruthy();

      // Selecting option triggers onChange and closes dropdown
      fireEvent.click(within(listbox).getByRole("option", { name: /كريم ممدوح/ }));
      expect(onChange).toHaveBeenCalledWith("mgr-staff-2");
      expect(screen.queryByRole("listbox")).toBeNull();
    });

    it("supports keyboard navigation (ArrowDown/ArrowUp/Enter/Escape) and restores focus to trigger", () => {
      const onChange = vi.fn();
      render(<WarehouseManagerSelect value="" onChange={onChange} options={mockOptions} />);

      const trigger = screen.getByRole("button", { name: "اختيار مدير المخزن" });
      trigger.focus();

      // Open with ArrowDown
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      const searchInput = screen.getByLabelText("البحث عن مدير");
      expect(document.activeElement).toBe(searchInput);

      // Navigate: index 0 -> unassigned, index 1 -> سامح إبراهيم, index 2 -> كريم ممدوح
      fireEvent.keyDown(searchInput, { key: "ArrowDown" });
      expect(searchInput.getAttribute("aria-activedescendant")).toBe("warehouse-manager-option-0");

      fireEvent.keyDown(searchInput, { key: "ArrowDown" });
      expect(searchInput.getAttribute("aria-activedescendant")).toBe("warehouse-manager-option-1");

      fireEvent.keyDown(searchInput, { key: "ArrowDown" });
      expect(searchInput.getAttribute("aria-activedescendant")).toBe("warehouse-manager-option-2");

      fireEvent.keyDown(searchInput, { key: "ArrowUp" });
      expect(searchInput.getAttribute("aria-activedescendant")).toBe("warehouse-manager-option-1");

      // Enter selects highlighted option and restores focus to trigger
      fireEvent.keyDown(searchInput, { key: "Enter" });
      expect(onChange).toHaveBeenCalledWith("mgr-admin-1");
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Open with Enter on trigger, then close with Escape and restore focus to trigger
      fireEvent.keyDown(trigger, { key: "Enter" });
      expect(screen.getByRole("listbox")).toBeTruthy();
      fireEvent.keyDown(screen.getByLabelText("البحث عن مدير"), { key: "Escape" });
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Escape while focus stays on trigger also closes dropdown
      fireEvent.click(trigger);
      expect(screen.getByRole("listbox")).toBeTruthy();
      fireEvent.keyDown(trigger, { key: "Escape" });
      expect(screen.queryByRole("listbox")).toBeNull();
    });

    it("renders clear button as a valid sibling control, clears selection, and restores focus", () => {
      const onChange = vi.fn();
      render(
        <WarehouseManagerSelect value="mgr-admin-1" onChange={onChange} options={mockOptions} />
      );

      const trigger = screen.getByRole("button", { name: "اختيار مدير المخزن" });
      const clearBtn = screen.getByRole("button", { name: "إلغاء اختيار المدير" });

      // Not nested inside trigger
      expect(trigger.contains(clearBtn)).toBe(false);

      fireEvent.click(clearBtn);
      expect(onChange).toHaveBeenCalledWith("");
      expect(document.activeElement).toBe(trigger);
    });

    it("surfaces remote error banner once while closed or open and invokes retry on click", () => {
      const retryMock = vi.fn();
      const remoteError: Remote<readonly ManagerOption[]> = {
        kind: "error",
        message: "فشل استرجاع قائمة المديرين من الخادم",
        retry: retryMock,
      };

      render(<WarehouseManagerSelect value="" onChange={vi.fn()} options={remoteError} />);

      const banner = screen.getByTestId("remote-error-banner");
      expect(banner.getAttribute("role")).toBe("alert");
      expect(banner.textContent).toContain("فشل استرجاع قائمة المديرين من الخادم");

      // Open dropdown and verify no duplicate alert is rendered
      fireEvent.click(screen.getByRole("button", { name: "اختيار مدير المخزن" }));
      expect(screen.getAllByRole("alert")).toHaveLength(1);

      fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
      expect(retryMock).toHaveBeenCalledTimes(1);
    });

    it("renders currentOnly inactive/unresolved badges and unknown-ID unavailable state truthfully", () => {
      const { rerender } = render(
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

      expect(screen.getByText("المدير الحالي معطل")).toBeTruthy();
      expect(screen.getByText(/عادل عبد المنعم/)).toBeTruthy();

      rerender(
        <WarehouseManagerSelect
          value="unlisted-mgr-77"
          onChange={vi.fn()}
          options={mockOptions}
        />
      );

      expect(screen.getByText("بيانات المدير الحالي غير متاحة")).toBeTruthy();
      expect(screen.queryByText("بدون مدير مخزن حاليًا")).toBeNull();
    });

    it("disables trigger when loading or disabled", () => {
      const { rerender } = render(
        <WarehouseManagerSelect
          value=""
          onChange={vi.fn()}
          options={{ kind: "loading" }}
        />
      );

      const trigger = screen.getByRole("button", { name: "اختيار مدير المخزن" }) as HTMLButtonElement;
      expect(trigger.disabled).toBe(true);
      expect(trigger.textContent).toContain("جاري تحميل قائمة المديرين...");

      rerender(
        <WarehouseManagerSelect
          value=""
          onChange={vi.fn()}
          options={mockOptions}
          disabled={true}
        />
      );
      expect(
        (screen.getByRole("button", { name: "اختيار مدير المخزن" }) as HTMLButtonElement).disabled
      ).toBe(true);
    });
  });
});
