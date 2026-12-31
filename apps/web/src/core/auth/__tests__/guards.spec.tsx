// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { Role, type UserDto } from "@alfahd/types";
import { RoleGuard } from "../guards";

const mockAuthState: { user: UserDto | null } = { user: null };
const mockNavigation = { pathname: "/dashboard" };

vi.mock("next/navigation", () => ({
  usePathname: () => mockNavigation.pathname,
}));

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: <T,>(selector: (state: { user: UserDto | null }) => T) => selector(mockAuthState),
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

describe("RoleGuard (#88)", () => {
  beforeEach(() => {
    mockAuthState.user = null;
    mockNavigation.pathname = "/dashboard";
  });

  afterEach(() => {
    cleanup();
  });

  it("renders protected content when role holds the required permission", () => {
    setUserRole(Role.TECHNICIAN);
    mockNavigation.pathname = "/ip-management";

    render(
      <RoleGuard permission="ips.read">
        <div data-testid="protected">IP Content</div>
      </RoleGuard>
    );

    expect(screen.getByTestId("protected")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders accessible ForbiddenState for CS and WAREHOUSE_STAFF on IP route", () => {
    mockNavigation.pathname = "/ip-management";

    for (const [deniedRole, expectedFallback] of [
      [Role.CS, "/tickets"],
      [Role.WAREHOUSE_STAFF, "/warehouses"],
    ] as const) {
      setUserRole(deniedRole);
      render(
        <RoleGuard permission="ips.read">
          <div data-testid="protected">IP Content</div>
        </RoleGuard>
      );

      expect(screen.queryByTestId("protected")).toBeNull();
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("غير مصرح بالوصول");
      const fallbackLink = screen.getByRole("link", { name: "العودة إلى الصفحة المتاحة" });
      expect(fallbackLink.getAttribute("href")).toBe(expectedFallback);

      cleanup();
    }
  });

  it("provides a link to the role's default live route when TECHNICIAN visits /dashboard", () => {
    setUserRole(Role.TECHNICIAN);
    mockNavigation.pathname = "/dashboard";

    render(
      <RoleGuard permission="dashboard.view">
        <div data-testid="dashboard">Dashboard</div>
      </RoleGuard>
    );

    expect(screen.queryByTestId("dashboard")).toBeNull();
    const fallbackLink = screen.getByRole("link", { name: "العودة إلى الصفحة المتاحة" });
    expect(fallbackLink.getAttribute("href")).toBe("/tickets");
  });

  it("supports anyOf permission checks", () => {
    setUserRole(Role.WAREHOUSE_STAFF);

    render(
      <RoleGuard anyOf={["employees.read", "employees.lookup"]}>
        <div data-testid="lookup">Lookup Allowed</div>
      </RoleGuard>
    );

    expect(screen.getByTestId("lookup")).toBeDefined();
  });
});
