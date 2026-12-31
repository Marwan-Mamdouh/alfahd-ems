import { describe, it, expect, vi, beforeEach } from "vitest";
import EmployeesPreviewRedirectPage from "../employees-preview/page";
import AttendancePreviewRedirectPage from "../attendance-preview/page";
import IpPreviewRedirectPage from "../ip-preview/page";
import WarehousesPreviewRedirectPage from "../warehouses-preview/page";
import InventoryPreviewRedirectPage from "../inventory-preview/page";
import RoutersPreviewRedirectPage from "../routers-preview/page";
import TicketsPreviewRedirectPage from "../tickets-preview/page";
import CustomersPreviewRedirectPage from "../customers-preview/page";
import MorningAssignmentPreviewRedirectPage from "../morning-assignment-preview/page";
import TechniciansPreviewRedirectPage from "../technicians-preview/page";
import TrackingPreviewRedirectPage from "../tracking-preview/page";

const { redirectMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

describe("Retired Preview Route Redirects (#88 / #89)", () => {
  beforeEach(() => {
    redirectMock.mockClear();
  });

  it("redirects /employees-preview to /employees", () => {
    expect(() => EmployeesPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/employees");
    expect(redirectMock).toHaveBeenCalledWith("/employees");
  });

  it("redirects /attendance-preview to /attendance", () => {
    expect(() => AttendancePreviewRedirectPage()).toThrow("NEXT_REDIRECT:/attendance");
    expect(redirectMock).toHaveBeenCalledWith("/attendance");
  });

  it("redirects /ip-preview to /ip-management", () => {
    expect(() => IpPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/ip-management");
    expect(redirectMock).toHaveBeenCalledWith("/ip-management");
  });

  it("redirects /warehouses-preview to /warehouses", () => {
    expect(() => WarehousesPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/warehouses");
    expect(redirectMock).toHaveBeenCalledWith("/warehouses");
  });

  it("redirects /inventory-preview to /inventory", () => {
    expect(() => InventoryPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/inventory");
    expect(redirectMock).toHaveBeenCalledWith("/inventory");
  });

  it("redirects /routers-preview to /routers", () => {
    expect(() => RoutersPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/routers");
    expect(redirectMock).toHaveBeenCalledWith("/routers");
  });

  it("redirects /tickets-preview to /tickets", () => {
    expect(() => TicketsPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/tickets");
    expect(redirectMock).toHaveBeenCalledWith("/tickets");
  });

  it("redirects /customers-preview to /customers", () => {
    expect(() => CustomersPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/customers");
    expect(redirectMock).toHaveBeenCalledWith("/customers");
  });

  it("redirects /morning-assignment-preview to /morning-assignment", () => {
    expect(() => MorningAssignmentPreviewRedirectPage()).toThrow(
      "NEXT_REDIRECT:/morning-assignment"
    );
    expect(redirectMock).toHaveBeenCalledWith("/morning-assignment");
  });

  it("redirects /technicians-preview to /technicians", () => {
    expect(() => TechniciansPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/technicians");
    expect(redirectMock).toHaveBeenCalledWith("/technicians");
  });

  it("redirects /tracking-preview to /live-map", () => {
    expect(() => TrackingPreviewRedirectPage()).toThrow("NEXT_REDIRECT:/live-map");
    expect(redirectMock).toHaveBeenCalledWith("/live-map");
  });
});
