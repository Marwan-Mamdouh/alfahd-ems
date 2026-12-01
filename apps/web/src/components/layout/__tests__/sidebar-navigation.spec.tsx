// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SidebarContent } from "../sidebar-content";
import { NAV_SECTIONS } from "../nav-config";
import { Role } from "@alfahd/types";

let currentRole: Role | undefined = Role.ADMIN;
let currentPathname = "/dashboard";

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: (selector: (state: { user?: { role: Role } }) => unknown) =>
    selector({ user: currentRole ? { role: currentRole } : undefined }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
}));

const EXCLUDED_UNSUPPORTED_HREFS = ["/tracking", "/tickets", "/customers", "/technicians"];
const EXCLUDED_UNSUPPORTED_LABELS = ["التتبع المباشر", "التذاكر", "العملاء", "الفنيون"];

describe("Sidebar Navigation Component (Issue #88 / F7)", () => {
  beforeEach(() => {
    currentRole = Role.ADMIN;
    currentPathname = "/dashboard";
  });

  afterEach(() => {
    cleanup();
  });

  describe("NAV_SECTIONS Structural Integrity", () => {
    it("contains no duplicate href entries across all sections", () => {
      const hrefs = NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.href));
      expect(new Set(hrefs).size).toBe(hrefs.length);
    });

    it("completely excludes unsupported Phase 3/4 and M3a modules from NAV_SECTIONS", () => {
      const hrefs = NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.href));
      for (const excludedHref of EXCLUDED_UNSUPPORTED_HREFS) {
        expect(hrefs).not.toContain(excludedHref);
      }
    });

    it("uses employees.view permission for the /employees navigation item", () => {
      const allItems = NAV_SECTIONS.flatMap((section) => section.items);
      const employeesItem = allItems.find((item) => item.href === "/employees");
      expect(employeesItem).toBeDefined();
      expect(employeesItem?.permission).toBe("employees.view");
      expect(employeesItem?.comingSoon).toBeUndefined();
    });
  });

  describe("Role-Based Navigation Matrix", () => {
    const matrix: Array<{
      label: string;
      role: Role | undefined;
      visibleLabels: string[];
      hiddenLabels: string[];
      clickableHrefs: string[];
    }> = [
      {
        label: "ADMIN",
        role: Role.ADMIN,
        visibleLabels: [
          "لوحة التحكم",
          "الحضور",
          "المخازن",
          "المخزون",
          "الراوترات",
          "عناوين IP",
          "الموظفون",
        ],
        hiddenLabels: EXCLUDED_UNSUPPORTED_LABELS,
        clickableHrefs: ["/dashboard", "/attendance", "/employees"],
      },
      {
        label: "WAREHOUSE_STAFF",
        role: Role.WAREHOUSE_STAFF,
        visibleLabels: ["المخازن", "المخزون", "الراوترات"],
        hiddenLabels: [
          "لوحة التحكم",
          "الحضور",
          "عناوين IP",
          "الموظفون",
          ...EXCLUDED_UNSUPPORTED_LABELS,
        ],
        clickableHrefs: [],
      },
      {
        label: "CS",
        role: Role.CS,
        visibleLabels: ["المخازن", "المخزون", "الراوترات"],
        hiddenLabels: [
          "لوحة التحكم",
          "الحضور",
          "عناوين IP",
          "الموظفون",
          ...EXCLUDED_UNSUPPORTED_LABELS,
        ],
        clickableHrefs: [],
      },
      {
        label: "TECHNICIAN",
        role: Role.TECHNICIAN,
        visibleLabels: ["عناوين IP", "الراوترات"],
        hiddenLabels: [
          "لوحة التحكم",
          "الحضور",
          "المخازن",
          "المخزون",
          "الموظفون",
          ...EXCLUDED_UNSUPPORTED_LABELS,
        ],
        clickableHrefs: [],
      },
      {
        label: "undefined",
        role: undefined,
        visibleLabels: [],
        hiddenLabels: [
          "لوحة التحكم",
          "الحضور",
          "المخازن",
          "المخزون",
          "الراوترات",
          "عناوين IP",
          "الموظفون",
          ...EXCLUDED_UNSUPPORTED_LABELS,
        ],
        clickableHrefs: [],
      },
      {
        label: "UNKNOWN",
        role: "UNKNOWN_ROLE" as Role,
        visibleLabels: [],
        hiddenLabels: [
          "لوحة التحكم",
          "الحضور",
          "المخازن",
          "المخزون",
          "الراوترات",
          "عناوين IP",
          "الموظفون",
          ...EXCLUDED_UNSUPPORTED_LABELS,
        ],
        clickableHrefs: [],
      },
    ];

    for (const row of matrix) {
      it(`enforces approved visibility and excludes unsupported items for ${row.label}`, () => {
        currentRole = row.role;
        render(<SidebarContent />);

        const nav = screen.getByRole("navigation", { name: "التنقل الرئيسي" });
        expect(nav.getAttribute("dir")).toBe("rtl");

        for (const label of row.visibleLabels) {
          expect(screen.getByText(label)).toBeTruthy();
        }
        for (const label of row.hiddenLabels) {
          expect(screen.queryByText(label)).toBeNull();
        }

        const links = screen.queryAllByRole("link").map((el) => el.getAttribute("href"));
        for (const href of row.clickableHrefs) {
          expect(links).toContain(href);
        }
        for (const excludedHref of EXCLUDED_UNSUPPORTED_HREFS) {
          expect(links).not.toContain(excludedHref);
        }
      });
    }
  });

  describe("Interactive Behavior & Accessibility", () => {
    it("marks active route with aria-current='page' and invokes onNavigate when clicked", () => {
      currentRole = Role.ADMIN;
      currentPathname = "/employees";
      const onNavigate = vi.fn();

      render(<SidebarContent onNavigate={onNavigate} />);

      const employeesLink = screen.getByRole("link", { name: "الموظفون" });
      expect(employeesLink.getAttribute("href")).toBe("/employees");
      expect(employeesLink.getAttribute("aria-current")).toBe("page");

      const dashboardLink = screen.getByRole("link", { name: "لوحة التحكم" });
      expect(dashboardLink.getAttribute("aria-current")).toBeNull();

      fireEvent.click(employeesLink);
      expect(onNavigate).toHaveBeenCalledTimes(1);
    });

    it("renders unmounted Phase 2 comingSoon modules as aria-disabled spans instead of links", () => {
      currentRole = Role.ADMIN;
      render(<SidebarContent />);

      const links = screen.getAllByRole("link").map((el) => el.getAttribute("href"));
      expect(links).not.toContain("/warehouses");
      expect(links).not.toContain("/inventory");
      expect(links).not.toContain("/routers");
      expect(links).not.toContain("/ip-management");

      const disabledLabels = ["المخازن", "المخزون", "الراوترات", "عناوين IP"];
      for (const label of disabledLabels) {
        const disabledEl = screen.getByTitle(`${label} (قريباً - بانتظار دمج مسار الإنتاج)`);
        expect(disabledEl.tagName.toLowerCase()).toBe("span");
        expect(disabledEl.getAttribute("aria-disabled")).toBe("true");
      }
    });
  });
});
