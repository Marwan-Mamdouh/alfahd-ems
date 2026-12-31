// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { Role, type UserDto } from "@alfahd/types";
import { getDefaultRouteForRole, getVisibleNavSections, NAV_SECTIONS } from "../nav-config";
import { SidebarContent } from "../sidebar-content";
import { Header } from "../header";

const mockAuthState: { user: UserDto | null } = { user: null };
const mockNavigation = { pathname: "/dashboard" };

vi.mock("next/navigation", () => ({
  usePathname: () => mockNavigation.pathname,
}));

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: <T,>(selector: (state: { user: UserDto | null }) => T) => selector(mockAuthState),
}));

vi.mock("@/core/api/axios-instance", () => ({
  logout: vi.fn().mockResolvedValue(undefined),
}));

function setUserRole(role: Role | null) {
  mockAuthState.user = role
    ? {
        id: `user-${role}`,
        email: `${role.toLowerCase()}@alfahd.local`,
        role,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      }
    : null;
}

describe("Production Navigation & Layout (#88)", () => {
  beforeEach(() => {
    mockAuthState.user = null;
    mockNavigation.pathname = "/dashboard";
  });

  afterEach(() => {
    cleanup();
  });

  it("includes live Phase 3 routes and excludes unsupported routes from NAV_SECTIONS", () => {
    const allHrefs = NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.href));
    for (const livePhase3 of [
      "/tickets",
      "/customers",
      "/morning-assignment",
      "/technicians",
      "/live-map",
    ]) {
      expect(allHrefs).toContain(livePhase3);
    }
    for (const excluded of ["/reports", "/settings"]) {
      expect(allHrefs).not.toContain(excluded);
    }
  });

  it("shows live and gated routes accurately for ADMIN", () => {
    setUserRole(Role.ADMIN);
    mockNavigation.pathname = "/employees";

    render(<SidebarContent />);

    expect(screen.getByRole("navigation", { name: "التنقل الرئيسي" })).toBeDefined();
    expect(screen.getByRole("link", { name: "لوحة التحكم" }).getAttribute("href")).toBe(
      "/dashboard"
    );
    const employeesLink = screen.getByRole("link", { name: "الموظفون" });
    expect(employeesLink.getAttribute("href")).toBe("/employees");
    expect(employeesLink.getAttribute("aria-current")).toBe("page");

    expect(screen.getByRole("link", { name: "الحضور" }).getAttribute("href")).toBe("/attendance");
    expect(screen.getByRole("link", { name: "المخازن" }).getAttribute("href")).toBe("/warehouses");
    expect(screen.getByRole("link", { name: "المخزون" }).getAttribute("href")).toBe("/inventory");
    expect(screen.getByRole("link", { name: "الراوترات" }).getAttribute("href")).toBe("/routers");
    expect(screen.getByRole("link", { name: "عناوين IP" }).getAttribute("href")).toBe(
      "/ip-management"
    );
  });

  it("shows live IP management, inventory, and routers links for TECHNICIAN", () => {
    setUserRole(Role.TECHNICIAN);
    mockNavigation.pathname = "/ip-management";

    render(<SidebarContent />);

    const ipLink = screen.getByRole("link", { name: "عناوين IP" });
    expect(ipLink.getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: "لوحة التحكم" })).toBeNull();
    expect(screen.queryByRole("link", { name: "الموظفون" })).toBeNull();
    expect(screen.queryByRole("link", { name: "الحضور" })).toBeNull();
    expect(screen.queryByText("المخازن")).toBeNull();
    expect(screen.getByRole("link", { name: "المخزون" }).getAttribute("href")).toBe("/inventory");
    expect(screen.getByRole("link", { name: "الراوترات" }).getAttribute("href")).toBe("/routers");
  });

  it("denies IP management and HR routes in sidebar for WAREHOUSE_STAFF and CS", () => {
    for (const role of [Role.WAREHOUSE_STAFF, Role.CS]) {
      setUserRole(role);
      render(<SidebarContent />);

      expect(screen.queryByText("لوحة التحكم")).toBeNull();
      expect(screen.queryByText("الموظفون")).toBeNull();
      expect(screen.queryByText("الحضور")).toBeNull();
      expect(screen.queryByText("عناوين IP")).toBeNull();
      expect(screen.getByText("المخازن")).toBeDefined();
      expect(screen.getByText("المخزون")).toBeDefined();
      expect(screen.getByText("الراوترات")).toBeDefined();

      cleanup();
    }
  });

  it("renders an empty navigation message when role is undefined", () => {
    setUserRole(null);
    render(<SidebarContent />);

    expect(screen.getByText("لا توجد صفحات متاحة لدورك الحالي.")).toBeDefined();
    expect(getVisibleNavSections(undefined)).toEqual([]);
  });

  it("computes default live route per role", () => {
    expect(getDefaultRouteForRole(Role.ADMIN)).toBe("/dashboard");
    expect(getDefaultRouteForRole(Role.TECHNICIAN)).toBe("/tickets");
    expect(getDefaultRouteForRole(Role.WAREHOUSE_STAFF)).toBe("/warehouses");
    expect(getDefaultRouteForRole(Role.CS)).toBe("/tickets");
    expect(getDefaultRouteForRole(undefined)).toBeNull();
  });

  it("renders Header with RTL logical padding and accessible logout button", () => {
    setUserRole(Role.ADMIN);
    const { container } = render(<Header />);

    const header = container.querySelector("header");
    expect(header?.className).toContain("ps-14");
    expect(header?.className).toContain("lg:ps-6");
    expect(screen.getByRole("button", { name: "تسجيل الخروج" })).toBeDefined();
  });
});
